// Local synthetic Mesa pilot only: real browser role actions, no production records.
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {createRequire} from "node:module";
import {readFileSync,writeFileSync} from "node:fs";
import {setTimeout as sleep} from "node:timers/promises";
const require=createRequire(import.meta.url);
const dbUrl=new URL(process.env.DATABASE_URL??"");
assert.equal(dbUrl.hostname,"127.0.0.1");assert.equal(dbUrl.pathname,"/dvinte_spell_storage_qa");
const authUrl=new URL(process.env.BETTER_AUTH_URL??"");assert.equal(authUrl.hostname,"127.0.0.1");assert.equal(authUrl.protocol,"http:");
assert.ok(process.env.BETTER_AUTH_SECRET?.includes("synthetic"));
if(process.argv[2]==="browser"&&process.env.STORAGE_QA_FLAGS_OFF==="true"){assert.equal(process.env.GM_SPELL_STORAGE_BROWSER_QA_ENABLED,"false");assert.equal(process.env.GM_SPELL_STORAGE_TEST_PILOT_ENABLED,"false");assert.equal(process.env.GM_SPELL_STORAGE_PILOT_ENABLED,"false");assert(!process.env.GM_SPELL_STORAGE_PILOT_CAMPAIGNS);}
else assert.equal(process.env.GM_SPELL_STORAGE_BROWSER_QA_ENABLED,"true");
const file=process.env.STORAGE_QA_FIXTURE;assert(file?.startsWith("/tmp/")&&file.endsWith(".json")&&!file.includes(".."));
const origin=authUrl.origin,mode=process.argv[2],width=Number(process.env.STORAGE_QA_WIDTH),optIn=process.env.STORAGE_QA_REAL_OPTIN==="true",custodyMode=process.env.STORAGE_QA_CUSTODY_MODE==="true";
assert([1280,390].includes(width));assert(["seed","browser"].includes(mode));
const {db}=require("../lib/db/client.ts"),schema=require("../lib/db/schema/index.ts"),{eq,and}=require("drizzle-orm");
const store=require("../lib/server/gm-campaign/store.ts");
const {applyAction}=require("../lib/rules/combat/engine.ts");
const targetId="qa-storage-target";
if(mode==="seed"){
 const {auth}=require("../lib/auth.ts"),{generateCharacter}=require("../lib/game/generate-character.ts"),{DEFAULT_GM_CAMPAIGN_SETTINGS}=require("../lib/game/gm-campaign/types.ts");
 const {applyEconomyCommand}=require("../lib/server/economy.ts"),{equipItemByInstance}=require("../lib/game/inventory.ts");
 const create=async name=>{const email=randomUUID()+"@example.invalid",password=randomUUID()+"QA!";
  const {user}=await auth.api.signUpEmail({body:{name,email,password}});return {id:user.id,email,password};};
 const gm=await create("GM Storage QA"),owner=await create("Mago Storage QA"),other=await create("Outro Storage QA");
 const base={...generateCharacter({classId:"wizard",level:12,seed:801,raceId:"human"}),id:randomUUID(),ownerId:owner.id,name:"Mago Storage QA",alignment:"NB",tokenId:"solar-fighter-m",baseScores:{str:10,dex:14,con:14,int:18,wis:10,cha:10},armorId:null,shieldId:null,gear:{},feats:[],goldCp:30_000_000,grimoire:{preparedSpells:{"wizard:1":["shocking-grasp","shocking-grasp","magic-missile"]},revision:1}};
 const bought=applyEconomyCommand(base,{action:"compose-buy",baseId:"club",masterwork:true,enhancement:1,specialAbilityIds:["ability-weap-spell-storing"]});
 assert(bought.ok);const instanceId=bought.ledgerEntry.instanceId;
 const equipped=equipItemByInstance(bought.build,{slot:"weapon",instanceId});assert(equipped.ok);
 const build=equipped.build,ally={...generateCharacter({classId:"fighter",level:5,seed:802,raceId:"human"}),id:randomUUID(),ownerId:other.id,name:"Outro Storage QA"};
 await db.insert(schema.character).values([build,ally].map(b=>({id:b.id,ownerId:b.ownerId,name:b.name,raceId:b.raceId,classId:b.classId,level:b.level,xp:b.xp,build:b})));
 const campaign=await store.createGmCampaign(gm.id,{title:"Arma Armazenadora QA "+width,description:"Synthetic disposable",alias:"GM",settings:{...DEFAULT_GM_CAMPAIGN_SETTINGS,fogOfWarDefaultMode:"off",enforceIlluminationConcealment:false,rollTimerMode:optIn?"timed-10s":"narrative-no-deadline"}});
 await store.updateGmCampaign(gm.id,campaign.id,{status:"active"});
 const invite=await store.createGmInvite(gm.id,campaign.id,{expiresInHours:24,maxUses:2});
 owner.heroId=(await store.acceptGmInvite(owner.id,"Mago",invite.token,{alias:"Mago",characterId:build.id})).heroId;
 other.heroId=(await store.acceptGmInvite(other.id,"Outro",invite.token,{alias:"Outro",characterId:ally.id})).heroId;
 const mapRef={kind:"blank",mode:"grid",width:16,height:12};
 const draft=await store.saveGmEncounterDraft(gm.id,campaign.id,{schemaVersion:1,title:"Arma Armazenadora QA",objective:"QA",publicDescription:"QA",mapPresetId:"blank:grid",mapRef,aiDifficulty:"adventurer",partySpawns:[{x:2,y:4},{x:2,y:7}],units:[{unitId:targetId,label:"Orc Storage QA",source:{kind:"srd",templateId:"orc"},team:"monsters",position:{x:12,y:4},control:"manual"}]});
 const published=await store.publishGmEncounter(gm.id,campaign.id,draft.id),session=await store.openGmSession(gm.id,campaign.id,{mapPresetId:"camp-night"});
 const snap=()=>store.readGmSessionSnapshot(gm.id,campaign.id,session.sessionId);
 const cmd=async(uid,command)=>store.executeGmSessionCommand(uid,campaign.id,session.sessionId,{expectedRevision:(await snap()).revision,idempotencyKey:randomUUID(),command});
 await cmd(gm.id,{type:"scene_set_map",mapRef});await cmd(gm.id,{type:"scene_move_hero",heroId:owner.heroId,position:{x:2,y:4}});await cmd(gm.id,{type:"scene_move_hero",heroId:other.heroId,position:{x:2,y:7}});
 await cmd(gm.id,{type:"start_encounter",revisionId:published.revisionId,seed:805,fromCurrentScene:true});
 const run=async()=>(await db.select().from(schema.gmEncounterRun).where(and(eq(schema.gmEncounterRun.sessionId,session.sessionId),eq(schema.gmEncounterRun.status,"active"))))[0];
 for(const r of (await run()).data.combat.interactiveRolls?.pending??[])await cmd(r.authorizedOwnerUserId??gm.id,{type:"combat_action",action:{type:"resolve-roll",actorId:r.actorId,rollRequestId:r.id}});
 const row=await run(),data=structuredClone(row.data);
 data.combat.turnIndex=data.combat.initiative.findIndex(i=>i.id===owner.heroId);
 data.combat.combatants.find(c=>c.id===owner.heroId).position={x:2,y:4};
 data.combat.combatants.find(c=>c.id===targetId).position={x:12,y:4};
 await db.update(schema.gmEncounterRun).set({data}).where(eq(schema.gmEncounterRun.id,row.id));
 writeFileSync(file,JSON.stringify({width,campaignId:campaign.id,sessionId:session.sessionId,gm,owner,other,characterId:build.id,instanceId}),{mode:0o600,flag:"wx"});
 console.log("Synthetic Mesa fixture",width,"ready.");process.exit(0);
}
const f=JSON.parse(readFileSync(file,"utf8"));assert.equal(f.width,width);assert.equal(process.env.GM_SPELL_STORAGE_TEST_CAMPAIGN_ID,f.campaignId);
assert([f.gm,f.owner,f.other].every(a=>a.email.endsWith("@example.invalid")));
const {chromium}=require("playwright-core");
const browser=await chromium.launch({executablePath:process.env.CHROMIUM,headless:true,args:["--enable-unsafe-swiftshader","--disable-background-timer-throttling"]});
const errors=[],base="/api/mesa/"+f.campaignId+"/sessoes/"+f.sessionId,url=origin+"/mesa/"+f.campaignId+"/sessao/"+f.sessionId;
const json=async(page,path,method="GET",data)=>{const r=await page.request.fetch(origin+path,{method,headers:{origin},...(data?{data}:{}),timeout:60000});assert.equal(r.status(),200,await r.text());return r.json();};
const run=async()=>(await db.select().from(schema.gmEncounterRun).where(and(eq(schema.gmEncounterRun.sessionId,f.sessionId),eq(schema.gmEncounterRun.status,"active"))))[0];
const ledger=async()=>(await db.select().from(schema.gmWeaponSpellStorage).where(eq(schema.gmWeaponSpellStorage.instanceId,f.instanceId)))[0]?.state;
const actor=s=>s.combatants.find(c=>c.id===f.owner.heroId),victim=s=>s.combatants.find(c=>c.id===targetId);
async function prepareStrike(){
 // Synthetic fixture resets only turn/geometry/HP/known RNG; never touches
 // the item ledger, prepared slot, actual physical damage or roll result.
 const row=await run(),data=structuredClone(row.data),s=data.combat,a=actor(s),t=victim(s);
 s.round++;s.turnIndex=s.initiative.findIndex(i=>i.id===f.owner.heroId);a.position={x:2,y:4};a.usedStandard=false;a.usedMove=true;a.usedFullRound=false;
 t.position={x:3,y:4};t.hp=t.maxHp=200;t.spellResistance=width===390?99:0;
 let chosen;
 for(let seed=1;seed<200;seed++){
  s.rngState=seed*9973;
  const probe=applyAction(structuredClone(s),{type:"attack",actorId:a.id,targetId:t.id,attackId:a.weaponItemId,damageMode:"lethal"});
  if(victim(probe).hp<t.hp){chosen=s.rngState;break;}
 }
 assert(chosen);s.rngState=chosen;
 await db.update(schema.gmEncounterRun).set({data}).where(eq(schema.gmEncounterRun.id,row.id));
}
const snap=page=>json(page,base+"/snapshot");
const wait=async(fn,label)=>{for(let i=0;i<300;i++){const x=await fn();if(x)return x;await sleep(200);}throw Error("Timeout: "+label);};
const button=(page,name)=>page.getByRole("button",{name}).filter({visible:true}).first();
let owner,gm,other;
async function panel(page,role){
 const region=page.getByRole("region",{name:"Arma armazenadora (piloto)"}).filter({visible:true}).first();
 if(width===390&&!await region.isVisible())await button(page,role==="gm"?/^Mestre(?: \(\d+\))?$/:/^Mesa$/).click();
 await region.waitFor();return region;
}
async function click(page,name,command,role="owner",useRollBanner=false){
 const control=useRollBanner?button(page,name):(await panel(page,role)).getByRole("button",{name}).first();
 const waiter=page.waitForResponse(r=>r.url()===origin+base+"/spell-storage-pilot"&&r.request().method()==="POST"&&r.request().postDataJSON()?.command?.type===command,{timeout:60000});
 const [res]=await Promise.all([waiter,control.click()]);assert.equal(res.status(),200,await res.text());return res.json();
}
try{
 const account=async(a)=>{const ctx=await browser.newContext({viewport:{width,height:900}}),page=await ctx.newPage();
  page.setDefaultTimeout(60000);page.on("pageerror",err=>errors.push(err.message));
  await page.addInitScript(()=>document.addEventListener("DOMContentLoaded",()=>{const s=document.createElement("style");s.textContent="nextjs-portal{display:none!important}";document.head.append(s)}));
  await page.route("**/*",route=>route.request().url().startsWith(origin+"/")?route.continue():route.abort());
  await json(page,"/api/auth/sign-in/email","POST",{email:a.email,password:a.password});
  await page.goto(url,{waitUntil:"domcontentloaded",timeout:120000});return page;};
 owner=await account(f.owner);gm=await account(f.gm);other=await account(f.other);
 const globalBefore=await json(owner,"/api/characters");
 assert.equal(globalBefore.characters.length,1);
 if(process.env.STORAGE_QA_FLAGS_OFF==="true"){
  for(const page of [owner,gm,other]){const view=await snap(page);assert.equal(view.spellStoragePilot,undefined);assert.equal(view.spellStorageCustody,undefined);assert.equal(await page.getByRole("region",{name:/Arma armazenadora \(piloto\)|Custódia de arma armazenadora/}).count(),0);}
  const denied=await gm.request.post(origin+base+"/spell-storage-pilot",{headers:{origin},data:{expectedRevision:(await snap(gm)).revision,idempotencyKey:randomUUID(),command:{type:"private_spell_storage_policy_set",enabled:true,acknowledgeRestrictions:true}}});assert.equal(denied.status(),404);
  assert.equal(await ledger(),undefined);assert.deepEqual(await json(owner,"/api/characters"),globalBefore);assert.deepEqual(errors,[]);console.log("PASS",width,"all flags OFF: absent controls and projection, authenticated GM API denial, no ledger/global change");
 } else {
 assert.equal((await snap(other)).spellStoragePilot,undefined);
 if(optIn){
   assert.equal((await snap(owner)).spellStoragePilot,undefined);
   assert.equal((await snap(gm)).spellStoragePilot.policy.enabled,false);
   await click(gm,/Habilitar piloto nesta campanha/,"private_spell_storage_policy_set","gm");
   await owner.reload({waitUntil:"domcontentloaded"});
   assert.equal((await snap(gm)).spellStoragePilot.policy.enabled,true);
 }
 const initial=await snap(owner);
 assert.equal(initial.spellStoragePilot.kind,"owner");assert.equal(initial.spellStoragePilot.preparedEntryIds.length,2);
 await click(owner,/Pedir carga de Toque Chocante · C1 #1/,"private_spell_storage_request");
 assert.equal((await ledger()).charge,null);
 await gm.reload({waitUntil:"domcontentloaded"});await click(gm,/Autorizar carga/,"private_spell_storage_decide","gm");
 const charged=await ledger();assert.equal(charged.charge.loadCasterLevel,12);assert.equal(charged.revision,1);
 assert.equal(actor((await run()).data.combat).preparedEntries.filter(e=>e.spent).length,1);
 console.log("PASS",width,"owner request + GM authorization");
 if(optIn){
   await gm.reload({waitUntil:"domcontentloaded"});
   await click(gm,/Desativar novas cargas/,"private_spell_storage_policy_set","gm");
   assert.equal((await snap(gm)).spellStoragePilot.policy.draining,true);
 }
 await owner.reload({waitUntil:"domcontentloaded"});assert.equal((await snap(owner)).spellStoragePilot.storedSpellNamePt,"Toque Chocante");
 if(custodyMode){
   const globalOther=await json(other,"/api/characters");
   const snapGm=await snap(gm);
   await store.executeGmSessionCommand(f.gm.id,f.campaignId,f.sessionId,{expectedRevision:snapGm.revision,idempotencyKey:randomUUID(),command:{type:"finish_encounter",outcome:"retreat",returnToScene:true}});
   const {runCampaignHeroShop}=require("../lib/server/gm-campaign/hero-sheet-store.ts"),{changeCampaignHeroEquipment}=require("../lib/server/gm-campaign/artifacts-store.ts");
   await runCampaignHeroShop(f.owner.id,f.campaignId,{action:"buy",itemId:"dagger",quantity:1});
   await changeCampaignHeroEquipment(f.owner.id,f.campaignId,{action:"equip",itemId:"dagger",slot:"weapon"});
   await owner.reload({waitUntil:"domcontentloaded"});
   const cpanel=page=>page.getByRole("region",{name:"Custódia de arma armazenadora"}).filter({visible:true}).first();
   const cclick=async(page,name,type)=>{const control=cpanel(page).getByRole("button",{name}).first();
     const [response]=await Promise.all([page.waitForResponse(r=>r.url()===origin+base+"/spell-storage-pilot"&&r.request().method()==="POST"&&r.request().postDataJSON()?.command?.type===type),control.click()]);assert.equal(response.status(),200,await response.text());};
   const getHero=async(id)=>(await db.select().from(schema.gmHero).where(eq(schema.gmHero.id,id)))[0];
   const item=(await getHero(f.owner.heroId)).build.inventoryInstances.find(i=>i.instanceId===f.instanceId);assert(item&&!item.boundSlot);
   await cpanel(owner).getByRole("combobox").selectOption(f.other.heroId);
   await cclick(owner,/Pedir transferência com carga/,"private_spell_storage_custody_request");
   const ownerView=(await snap(owner)).spellStorageCustody,recipientView=(await snap(other)).spellStorageCustody;
   assert.equal(ownerView.requests[0].role,"requester");assert.equal(recipientView.requests[0].role,"recipient");assert.equal((await snap(gm)).spellStorageCustody?.requests?.length??0,0);
   assert(!JSON.stringify(recipientView).includes(charged.charge.castId));assert(!JSON.stringify(recipientView).includes(charged.charge.entryId));assert(!JSON.stringify(recipientView).includes("loadCasterLevel"));
   await other.reload({waitUntil:"domcontentloaded"});await cclick(other,/Aceitar a arma carregada/,"private_spell_storage_custody_decide");
   assert.equal((await ledger()).ownerId,f.other.id);assert.deepEqual((await ledger()).charge,charged.charge);
   assert.deepEqual((await getHero(f.other.heroId)).build.inventoryInstances.find(i=>i.instanceId===f.instanceId),item);
   assert(!(await getHero(f.owner.heroId)).build.inventoryInstances.some(i=>i.instanceId===f.instanceId));
   const beforeGold=(await getHero(f.other.heroId)).build.goldCp;
   const ownerRemoval=process.env.STORAGE_QA_CUSTODY_OWNER_REMOVAL==="true";
   await other.reload({waitUntil:"domcontentloaded"});
   await cclick(other,ownerRemoval?/Preparar retirada definitiva do item/:width===1280?/Pedir cotação de venda/:/Pedir destruição sem recompensa/,"private_spell_storage_custody_request");
   await gm.reload({waitUntil:"domcontentloaded"});
   if(ownerRemoval)assert.equal((await snap(gm)).spellStorageCustody?.requests?.length??0,0);
   const approver=ownerRemoval?other:gm;
   await approver.reload({waitUntil:"domcontentloaded"});const request=(await snap(approver)).spellStorageCustody.requests[0];
   await cclick(approver,ownerRemoval?/Confirmo retirada definitiva sem recompensa/:width===1280?/Confirmar venda e saída da carga/:/Confirmar destruição/,"private_spell_storage_custody_decide");
   const retired=await ledger();assert.equal(retired.charge,null);assert.equal(retired.receipts.at(-1).retireReason,ownerRemoval?"account-removal":width===1280?"sell":"destroy");
   const afterHero=await getHero(f.other.heroId);assert(!afterHero.build.inventoryInstances.some(i=>i.instanceId===f.instanceId));assert.equal(afterHero.build.goldCp,beforeGold+(request.saleCp??0));
   assert.deepEqual(await json(owner,"/api/characters"),globalBefore);assert.deepEqual(await json(other,"/api/characters"),globalOther);
   for(const page of [owner,other,gm])assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
   assert.deepEqual(errors,[]);console.log("PASS",width,"exact bilateral transfer plus "+(ownerRemoval?"owner-only terminal withdrawal":width===1280?"GM sale":"GM destruction")+", charge/price/custody/global isolation.");
 }else{
 await prepareStrike();await owner.reload({waitUntil:"domcontentloaded"});
 await click(owner,/Atacar com arma armazenadora: Orc Storage QA/,"private_spell_storage_strike");
 const firstOffer=(await ledger()).pending;assert(firstOffer);
 if(optIn&&width===1280){
   await sleep(Math.max(0,firstOffer.deadlineAtMs-Date.now()+100));
   await snap(other);
   await wait(async()=>!(await ledger()).pending,"offer timeout preserves charge");
 }else await click(owner,/Manter carga/,"private_spell_storage_strike_decide");
 assert.equal((await ledger()).pending,null);assert.equal((await ledger()).charge.castId,charged.charge.castId);
 console.log("PASS",width,"physical hit + decline exact charge");
 await prepareStrike();await owner.reload({waitUntil:"domcontentloaded"});
 await click(owner,/Atacar com arma armazenadora: Orc Storage QA/,"private_spell_storage_strike");
 const before=(await run()).data.combat,offer=await ledger();assert(offer.pending);
 await owner.reload({waitUntil:"domcontentloaded"});assert.equal((await snap(owner)).spellStoragePilot.hitId,offer.pending.hitId);
 await click(owner,/Descarregar Toque Chocante/,"private_spell_storage_strike_decide");
 if(width===390){
   const state=(await run()).data.combat,req=state.interactiveRolls.pending.find(r=>r.continuation.kind==="private-spell-storage-sr");
   assert(req);assert.equal(req.bonus,12);assert.equal((await ledger()).charge.castId,charged.charge.castId);
   assert.equal((await snap(other)).spellStoragePilot,undefined);assert(!(JSON.stringify(await snap(other))).includes(req.id));
   await click(owner,/Rolar d20/,"private_spell_storage_sr_roll","owner",true);
   const resolved=(await run()).data.combat.interactiveRolls.recentResolved.find(r=>r.id===req.id);
   assert.equal(resolved.resolutionSource,"manual");assert.equal(resolved.result.passed,false);
 }
 const after=(await run()).data.combat;assert.equal((await ledger()).charge,null);
 const effect=after.log.slice(before.log.length).find(e=>e.tag==="equipment-spell-storage-discharge");assert(effect);
 assert.equal(effect.dice.length,width===390?0:5);assert.equal(victim(after).hp,victim(before).hp-effect.dealt);
 assert.deepEqual(actor(after).preparedEntries,actor(before).preparedEntries);
 assert.equal(after.log.filter(e=>e.type==="hit").length,before.log.filter(e=>e.type==="hit").length);
 assert.deepEqual(await json(owner,"/api/characters"),globalBefore);
 assert.equal(await owner.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
 assert.equal(await gm.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
 assert.deepEqual(errors,[]);
 console.log("PASS",width,"reload, discharge, P3 "+(width===390?"manual resisted":"no SR")+", exact custody and global untouched");
 }
 }
}catch(error){for(const page of [owner,gm,other].filter(Boolean)){console.log("QA UI:",(await page.locator("body").innerText()).slice(-2000));}throw error;}
finally{await browser.close();}
process.exit(0);
