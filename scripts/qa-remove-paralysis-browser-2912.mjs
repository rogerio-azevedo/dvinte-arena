// QA only: real Mesa ActionBar, synthetic PostgreSQL, two independent encounters.
// Run with node --import tsx scripts/qa-remove-paralysis-browser-2812.mjs seed
// then start Next on BETTER_AUTH_URL and run ... browser. No cast API fallback.
// Or run ... pg on a freshly seeded independent disposable database/fixture.
// Do not run pg and browser against the same seed (slots legitimately spent).
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
const require=createRequire(import.meta.url);
const dbUrl=new URL(process.env.DATABASE_URL??'');
assert.equal(dbUrl.hostname,'127.0.0.1');assert.equal(dbUrl.pathname,'/dvinte_remove_paralysis_qa');
assert.ok(['postgres:','postgresql:'].includes(dbUrl.protocol));
const originUrl=new URL(process.env.BETTER_AUTH_URL??'');
assert.equal(originUrl.protocol,'http:');assert.equal(originUrl.hostname,'127.0.0.1');assert.equal(originUrl.pathname,'/');
const origin=originUrl.origin;
assert.equal(process.env.GM_CAMPAIGN_ENABLED,'true');assert.ok(process.env.BETTER_AUTH_SECRET?.includes('remove-paralysis'));
const fixturePath=process.env.REMOVE_PARALYSIS_QA_FIXTURE??'/tmp/dvinte-remove-paralysis-browser-qa.json';
assert.ok(fixturePath.startsWith('/tmp/')&&fixturePath.endsWith('.json')&&!fixturePath.includes('..'));
const digest=v=>createHash('sha256').update(JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x)).digest('hex');
const mode=process.argv[2];assert.ok(['seed','pg','browser'].includes(mode));
if(mode==='seed'){
 const {generateCharacter}=require('../lib/game/generate-character.ts'),{getSpell}=require('../lib/rules/spells/catalog.ts');
 const {DEFAULT_GM_CAMPAIGN_SETTINGS}=require('../lib/game/gm-campaign/types.ts');
 const {auth}=require('../lib/auth.ts'),{db}=require('../lib/db/client.ts'),schema=require('../lib/db/schema/index.ts'),store=require('../lib/server/gm-campaign/store.ts'),{eq}=require('drizzle-orm');
 const create=async(name)=>{const email=randomUUID()+'@example.invalid',password=randomUUID()+'QA!';const {user}=await auth.api.signUpEmail({body:{name,email,password}});return {id:user.id,email,password};};
 const fixtures=[];
 for(const width of (process.env.QA_WIDTH?[Number(process.env.QA_WIDTH)]:[1280,390])){
  const gm=await create('GM Paralysis QA'),owner=await create('Cleric Paralysis QA'),other=await create('Peer Paralysis QA');
  const cleric={...generateCharacter({classId:'cleric',level:14,seed:802,raceId:'human'}),id:randomUUID(),ownerId:owner.id,name:'QA Cleanse Caster',alignment:'NB',deityId:'pelor',domains:['domain:sun','domain:healing'],baseScores:{str:14,dex:14,con:14,int:12,wis:24,cha:18},spells:[],feats:['extend-spell','divine-metamagic'],divineMetamagicFeatId:'extend-spell',grimoire:{revision:1,preparedSpells:{'cleric:2':['remove-paralysis','remove-paralysis']},domainPreparedSpells:{}}};
  const fighter={...generateCharacter({classId:'fighter',level:13,seed:803,raceId:'human'}),id:randomUUID(),ownerId:other.id,name:'QA Cleanse Ally'};
  await db.insert(schema.character).values([cleric,fighter].map(b=>({id:b.id,ownerId:b.ownerId,name:b.name,raceId:b.raceId,classId:b.classId,level:b.level,xp:b.xp,build:b})));
  const globals=[];for(const b of [cleric,fighter])globals.push({id:b.id,hash:digest(await db.select().from(schema.character).where(eq(schema.character.id,b.id)))});
  const camp=await store.createGmCampaign(gm.id,{title:'QA Remove Paralysis '+width,description:'Synthetic disposable',alias:'GM',settings:{...DEFAULT_GM_CAMPAIGN_SETTINGS,fogOfWarDefaultMode:'off',rollTimerMode:width===1280?'narrative-no-deadline':'timed-10s',hideSaveDcFromPlayers:true}});await store.updateGmCampaign(gm.id,camp.id,{status:'active'});
  const invite=await store.createGmInvite(gm.id,camp.id,{expiresInHours:24,maxUses:2});owner.heroId=(await store.acceptGmInvite(owner.id,'Caster',invite.token,{alias:'Caster',characterId:cleric.id})).heroId;other.heroId=(await store.acceptGmInvite(other.id,'Ally',invite.token,{alias:'Ally',characterId:fighter.id})).heroId;assert(owner.heroId&&other.heroId);
  const mapRef={kind:'blank',mode:'grid',width:16,height:12};const units=[{unitId:'qa-excluded',label:'QA Excluded Ally',source:{kind:'srd',templateId:'orc'},team:'party',position:{x:5,y:4},control:'manual'},{unitId:'qa-foe',label:'QA Foe',source:{kind:'srd',templateId:'orc'},team:'monsters',position:{x:12,y:9},control:'manual'}];
  const draft=await store.saveGmEncounterDraft(gm.id,camp.id,{schemaVersion:1,title:'QA Remove Paralysis',objective:'QA',publicDescription:'QA',mapPresetId:'blank:grid',mapRef,aiDifficulty:'adventurer',partySpawns:[{x:3,y:4},{x:4,y:4}],units});
  const pub=await store.publishGmEncounter(gm.id,camp.id,draft.id),sess=await store.openGmSession(gm.id,camp.id,{mapPresetId:'camp-night'});
  const snap=()=>store.readGmSessionSnapshot(gm.id,camp.id,sess.sessionId),command=async(uid,command)=>store.executeGmSessionCommand(uid,camp.id,sess.sessionId,{expectedRevision:(await snap()).revision,idempotencyKey:randomUUID(),command});
  await command(gm.id,{type:'scene_set_map',mapRef});await command(gm.id,{type:'scene_move_hero',heroId:owner.heroId,position:{x:3,y:4}});await command(gm.id,{type:'scene_move_hero',heroId:other.heroId,position:{x:4,y:4}});
  await command(gm.id,{type:'start_encounter',revisionId:pub.revisionId,seed:802});
  const owners=new Map([[owner.heroId,owner.id],[other.heroId,other.id]]);
  for(let i=0;i<30;i++){const p=(await snap()).encounter.combat.interactiveRolls?.pending.find(r=>r.status==='pending');if(!p)break;await command(owners.get(p.actorId)??gm.id,{type:'combat_action',action:{type:'resolve-roll',actorId:p.actorId,rollRequestId:p.id}});}
  const row=(await db.select().from(schema.gmEncounterRun).where(eq(schema.gmEncounterRun.sessionId,sess.sessionId)))[0];assert(row);const data=structuredClone(row.data);assert.equal(data.combat.interactiveRolls?.pending.length??0,0);
  const c=data.combat.combatants.find(u=>u.id===owner.heroId),a=data.combat.combatants.find(u=>u.id===other.heroId),excluded=data.combat.combatants.find(u=>u.name==='QA Excluded Ally');assert(c&&a&&excluded);
  // Initial controlled geometry/injury only, no DB writer after cast.
  c.position={x:3,y:4};a.position={x:4,y:4};excluded.position={x:5,y:4};a.hp=a.maxHp;data.combat.turnIndex=data.combat.initiative.findIndex(i=>i.id===c.id);c.usedStandard=c.usedMove=c.usedFullRound=false;
  c.activeEffects=[...(c.activeEffects??[]),{id:'qa-slow-effect',effectSpecId:'spell:slow',appliedRound:1,conditions:[],slowed:true,dc:18,saveType:'will',label:'Lentidão',remainingRounds:10}];
  a.conditions=[...new Set([...a.conditions,'paralyzed','helpless'])];
  a.activeEffects=[...(a.activeEffects??[]),{id:'qa-hold-effect',effectSpecId:'spell:hold-person',appliedRound:1,conditions:['paralyzed','helpless'],dc:18,saveType:'will',label:'Imobilizar Pessoa',remainingRounds:10}];
  excluded.conditions=[...new Set([...excluded.conditions,'paralyzed'])];
  excluded.activeEffects=[...(excluded.activeEffects??[]),{id:'qa-excluded-hold',effectSpecId:'spell:hold-person',appliedRound:1,conditions:['paralyzed'],dc:18,saveType:'will',remainingRounds:10}];
  await db.update(schema.gmEncounterRun).set({data}).where(eq(schema.gmEncounterRun.id,row.id));
  const entries=c.preparedEntries.filter(e=>e.spellId==='remove-paralysis'&&e.executable&&!e.spent);assert.equal(entries.length,2);assert(entries.every(e=>e.circle===2&&e.progressionId==='cleric'&&!e.domainRestricted));
  fixtures.push({width,campaignId:camp.id,sessionId:sess.sessionId,gm,owner,other,globals,casterName:c.name,allyName:a.name,excludedId:excluded.id,excludedName:excluded.name,spellName:getSpell('remove-paralysis').name,entryIds:entries.map(e=>e.entryId),});
 }
 writeFileSync(fixturePath,JSON.stringify(fixtures),{mode:0o600,flag:'wx'});console.log('Synthetic Mesa fixture(s) seeded. No credentials printed.');process.exit(0);
}
const fixtures=JSON.parse(readFileSync(fixturePath,'utf8'));assert(fixtures.every(f=>[f.gm,f.owner,f.other].every(a=>a.email.endsWith('@example.invalid'))));
const {db}=require('../lib/db/client.ts'),schema=require('../lib/db/schema/index.ts'),{eq}=require('drizzle-orm');
const spellId='remove-paralysis';
const envelope=(s,action)=>({expectedRevision:s.revision,idempotencyKey:randomUUID(),command:{type:'combat_action',action}});
const get=(s,id)=>s.encounter.combat.combatants.find(c=>c.id===id);
const pending=s=>s.encounter.combat.interactiveRolls.pending.filter(r=>r.kind==='save'&&r.continuation.kind==='remove-paralysis-retry');
const spent=(s,f)=>get(s,f.owner.heroId).preparedEntries.filter(e=>e.spellId===spellId&&e.spent).map(e=>e.entryId);
const readCanonical=async f=>(await db.select().from(schema.gmEncounterRun).where(eq(schema.gmEncounterRun.sessionId,f.sessionId)))[0].data.combat;
async function verifyGlobals(f){for(const g of f.globals)assert.equal(digest(await db.select().from(schema.character).where(eq(schema.character.id,g.id))),g.hash);}
const until=async(fn,label,timeout=90000)=>{const end=Date.now()+timeout;while(Date.now()<end){const value=await fn();if(value)return value;await delay(200)}throw Error('Timeout: '+label)};
function inspectFinal(state,f,requests,source){
 assert.deepEqual(spent(state,f),[f.entryIds[1]]);
 const resolved=state.encounter.combat.interactiveRolls.recentResolved.filter(r=>requests.some(x=>x.id===r.id));
 assert.equal(resolved.length,2);
 for(const r of resolved){
  assert.equal(r.resolutionSource,source);assert.equal(r.status,source==='timeout'?'expired':'resolved');
  const effectId=r.actorId===f.owner.heroId?'qa-slow-effect':'qa-hold-effect';
  assert.equal(get(state,r.actorId).activeEffects.some(e=>e.id===effectId),!r.result.passed);
 }
 assert(get(state,f.excludedId).activeEffects.some(e=>e.id==='qa-excluded-hold'));
 assert.equal(pending(state).length,0);
}
const castAction=(f)=>({type:'cast',actorId:f.owner.heroId,spellId,preparedEntryId:f.entryIds[1],targetId:f.owner.heroId,targetIds:[f.owner.heroId,f.other.heroId]});
if(mode==='pg'){
 const store=require('../lib/server/gm-campaign/store.ts');
 for(const f of fixtures){
  const snap=(uid=f.gm.id)=>store.readGmSessionSnapshot(uid,f.campaignId,f.sessionId),send=(uid,e)=>store.executeGmSessionCommand(uid,f.campaignId,f.sessionId,e);
  const initial=await snap(),action=castAction(f),wire=envelope(initial,action);
  await assert.rejects(send(f.other.id,wire));assert.deepEqual(spent(await snap(),f),[]);
  const receipt=await send(f.owner.id,wire);assert.deepEqual(await send(f.owner.id,wire),receipt);
  const after=await snap(),requests=pending(after);assert.equal(requests.length,2);assert.deepEqual(spent(after,f),[f.entryIds[1]]);
  for(const r of requests){
   const owner=r.actorId===f.owner.heroId?f.owner:f.other,wrong=owner===f.owner?f.other:f.owner;
   const roll=envelope(await snap(),{type:'resolve-roll',actorId:r.actorId,rollRequestId:r.id});
   await assert.rejects(send(wrong.id,roll));await assert.rejects(send(f.gm.id,roll));
   const view=await snap(owner.id);assert.equal(view.encounter.combat.interactiveRolls.pending.filter(x=>x.kind==='save').length,1);
   const result=await send(owner.id,roll);assert.deepEqual(await send(owner.id,roll),result);
  }
  inspectFinal(await snap(),f,requests,'manual');await verifyGlobals(f);console.log('PASS PG',f.width,'owner-only P3, exact C2, GM/peer denied, replay, global isolation');
 }
 process.exit(0);
}
const {chromium}=require('playwright-core');const browser=await chromium.launch({executablePath:process.env.CHROMIUM,headless:true,args:['--enable-unsafe-swiftshader','--disable-background-timer-throttling']});
const errors=[];
const json=async(page,path,method='GET',data)=>{const res=await page.request.fetch(origin+path,{method,headers:{origin},...(data?{data}:{}),timeout:45000});assert.equal(res.status(),200,path+' '+(await res.text()).slice(0,160));return res.json()};
try{for(const f of fixtures){
 const base='/api/mesa/'+f.campaignId+'/sessoes/'+f.sessionId,url=origin+'/mesa/'+f.campaignId+'/sessao/'+f.sessionId;
 const account=async(a,width)=>{const context=await browser.newContext({viewport:{width,height:900}}),p=await context.newPage();p.setDefaultTimeout(90000);p.on('pageerror',e=>errors.push(e.message));await p.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{const s=document.createElement('style');s.textContent='nextjs-portal{display:none!important}';document.head.append(s)}));await p.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());await json(p,'/api/auth/sign-in/email','POST',{email:a.email,password:a.password});await p.goto(url,{waitUntil:'domcontentloaded',timeout:120000});return p;};
 const gm=await account(f.gm,1280),owner=await account(f.owner,f.width),other=await account(f.other,f.width);
 const snap=()=>json(gm,base+'/snapshot'),button=(p,name)=>p.getByRole('button',{name}).filter({visible:true}).first();
 const initial=await snap();assert.deepEqual(spent(initial,f),[]);
 await button(owner,/^Magia/).click();await owner.getByRole('searchbox',{name:'Buscar magia'}).fill(f.spellName);await button(owner,new RegExp(f.spellName,'i')).click();
 const picker=owner.getByLabel('Espaço preparado da magia');await picker.selectOption(f.entryIds[1]);
 const group=owner.getByRole('group',{name:'Alvos múltiplos da magia'}).filter({visible:true}).last();await group.waitFor();
 await group.getByRole('button',{name:new RegExp(f.casterName)}).click();await group.getByRole('button',{name:new RegExp(f.allyName)}).click();
 assert.equal(await group.getByRole('button',{name:new RegExp(f.excludedName)}).getAttribute('aria-pressed'),'false');assert.deepEqual(spent(await snap(),f),[]);
 const wait=owner.waitForResponse(r=>r.url()===origin+base+'/commands'&&r.request().method()==='POST'&&r.request().postDataJSON()?.command?.action?.spellId===spellId);
 await group.getByRole('button',{name:/Conjurar \(2\//}).click();const response=await wait;assert.equal(response.status(),200);const actual=response.request().postDataJSON().command.action;
 assert.deepEqual(actual.targetIds,castAction(f).targetIds);assert.equal(actual.preparedEntryId,f.entryIds[1]);
 const after=await snap(),requests=pending(after);assert.equal(requests.length,2);assert.deepEqual(spent(after,f),[f.entryIds[1]]);
 if(f.width===1280){
  for(const [p,a] of [[owner,f.owner],[other,f.other]]){
   await p.reload({waitUntil:'domcontentloaded'});await p.getByTestId('pending-roll-card-'+a.heroId).getByRole('button',{name:/Rolar d20/}).click();
  }
 }else{
  await owner.reload({waitUntil:'domcontentloaded'});await other.reload({waitUntil:'domcontentloaded'});
 }
 const done=await until(async()=>{const s=await snap();return pending(s).length===0?s:null},'P3 settlement');
 inspectFinal(done,f,requests,f.width===1280?'manual':'timeout');
 await owner.reload({waitUntil:'domcontentloaded'});await other.reload({waitUntil:'domcontentloaded'});
 const canonical=await readCanonical(f);assert.equal(canonical.interactiveRolls.recentResolved.filter(r=>requests.some(x=>x.id===r.id)).length,2);
 assert(await owner.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 assert(await other.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await verifyGlobals(f);console.log('PASS Browser',f.width,'2 explicit targets, exact C2, P3',f.width===1280?'manual':'timeout/reload','excluded unchanged, global untouched');
 await Promise.all([gm.context().close(),owner.context().close(),other.context().close()]);
}assert.deepEqual(errors,[]);}finally{await browser.close();}
