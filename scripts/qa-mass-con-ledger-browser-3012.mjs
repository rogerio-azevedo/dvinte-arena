// QA only: real Mesa ActionBar, synthetic PostgreSQL, two independent encounters.
// Run with node --import tsx scripts/qa-mass-con-ledger-browser-3012.mjs seed
// then start Next on BETTER_AUTH_URL and run ... browser. No cast API fallback.
// Or run ... pg on a freshly seeded independent disposable database/fixture.
// Do not run pg and browser against the same seed (slots legitimately spent).
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
const require=createRequire(import.meta.url);
const dbUrl=new URL(process.env.DATABASE_URL??'');
assert.equal(dbUrl.hostname,'127.0.0.1');assert.equal(dbUrl.pathname,'/dvinte_mass_con_ledger_qa');
assert.ok(['postgres:','postgresql:'].includes(dbUrl.protocol));
const originUrl=new URL(process.env.BETTER_AUTH_URL??'');
assert.equal(originUrl.protocol,'http:');assert.equal(originUrl.hostname,'127.0.0.1');assert.equal(originUrl.pathname,'/');
const origin=originUrl.origin;
assert.equal(process.env.GM_CAMPAIGN_ENABLED,'true');assert.ok(process.env.BETTER_AUTH_SECRET?.includes('mass-bears'));
const fixturePath=process.env.MASS_CON_LEDGER_BROWSER_FIXTURE??'/tmp/dvinte-mass-con-ledger-browser-qa.json';
assert.ok(fixturePath.startsWith('/tmp/')&&fixturePath.endsWith('.json')&&!fixturePath.includes('..'));
const digest=v=>createHash('sha256').update(JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x)).digest('hex');
const mode=process.argv[2];assert.ok(['seed','pg','browser'].includes(mode));
if(mode==='seed'){
 const {generateCharacter}=require('../lib/game/generate-character.ts'),{getSpell}=require('../lib/rules/spells/catalog.ts');
 const {DEFAULT_GM_CAMPAIGN_SETTINGS}=require('../lib/game/gm-campaign/types.ts');
 const {auth}=require('../lib/auth.ts'),{db}=require('../lib/db/client.ts'),schema=require('../lib/db/schema/index.ts'),store=require('../lib/server/gm-campaign/store.ts'),{eq}=require('drizzle-orm');
 const create=async(name)=>{const email=randomUUID()+'@example.invalid',password=randomUUID()+'QA!';const {user}=await auth.api.signUpEmail({body:{name,email,password}});return {id:user.id,email,password};};
 const fixtures=[];
 for(const width of [1280,390]){
  const gm=await create('GM Bears QA'),owner=await create('Cleric Bears QA'),other=await create('Peer Bears QA');
  const cleric={...generateCharacter({classId:'cleric',level:14,seed:802,raceId:'human'}),id:randomUUID(),ownerId:owner.id,name:'QA Bear Caster',alignment:'NB',deityId:'pelor',domains:['domain:sun','domain:healing'],baseScores:{str:14,dex:14,con:14,int:12,wis:24,cha:18},spells:[],feats:['extend-spell','divine-metamagic'],divineMetamagicFeatId:'extend-spell',grimoire:{revision:1,preparedSpells:{'cleric:6':['bears-endurance-mass','bears-endurance-mass']},domainPreparedSpells:{}}};
  const fighter={...structuredClone(cleric),id:randomUUID(),ownerId:other.id,name:'QA Bear Ally'};
  await db.insert(schema.character).values([cleric,fighter].map(b=>({id:b.id,ownerId:b.ownerId,name:b.name,raceId:b.raceId,classId:b.classId,level:b.level,xp:b.xp,build:b})));
  const globals=[];for(const b of [cleric,fighter])globals.push({id:b.id,hash:digest(await db.select().from(schema.character).where(eq(schema.character.id,b.id)))});
  const camp=await store.createGmCampaign(gm.id,{title:'QA Mass Bears '+width,description:'Synthetic disposable',alias:'GM',settings:{...DEFAULT_GM_CAMPAIGN_SETTINGS,fogOfWarDefaultMode:'off'}});await store.updateGmCampaign(gm.id,camp.id,{status:'active'});
  const invite=await store.createGmInvite(gm.id,camp.id,{expiresInHours:24,maxUses:2});owner.heroId=(await store.acceptGmInvite(owner.id,'Caster',invite.token,{alias:'Caster',characterId:cleric.id})).heroId;other.heroId=(await store.acceptGmInvite(other.id,'Ally',invite.token,{alias:'Ally',characterId:fighter.id})).heroId;assert(owner.heroId&&other.heroId);
  const mapRef={kind:'blank',mode:'grid',width:16,height:12};const units=[{unitId:'qa-excluded',label:'QA Excluded Ally',source:{kind:'srd',templateId:'orc'},team:'party',position:{x:5,y:4},control:'manual'},{unitId:'qa-foe',label:'QA Foe',source:{kind:'srd',templateId:'orc'},team:'monsters',position:{x:12,y:9},control:'manual'}];
  const draft=await store.saveGmEncounterDraft(gm.id,camp.id,{schemaVersion:1,title:'QA Bears',objective:'QA',publicDescription:'QA',mapPresetId:'blank:grid',mapRef,aiDifficulty:'adventurer',partySpawns:[{x:3,y:4},{x:4,y:4}],units});
  const pub=await store.publishGmEncounter(gm.id,camp.id,draft.id),sess=await store.openGmSession(gm.id,camp.id,{mapPresetId:'camp-night'});
  const snap=()=>store.readGmSessionSnapshot(gm.id,camp.id,sess.sessionId),command=async(uid,command)=>store.executeGmSessionCommand(uid,camp.id,sess.sessionId,{expectedRevision:(await snap()).revision,idempotencyKey:randomUUID(),command});
  await command(gm.id,{type:'scene_set_map',mapRef});await command(gm.id,{type:'scene_move_hero',heroId:owner.heroId,position:{x:3,y:4}});await command(gm.id,{type:'scene_move_hero',heroId:other.heroId,position:{x:4,y:4}});
  await command(gm.id,{type:'start_encounter',revisionId:pub.revisionId,seed:802});
  const owners=new Map([[owner.heroId,owner.id],[other.heroId,other.id]]);
  for(let i=0;i<30;i++){const p=(await snap()).encounter.combat.interactiveRolls?.pending.find(r=>r.status==='pending');if(!p)break;await command(owners.get(p.actorId)??gm.id,{type:'combat_action',action:{type:'resolve-roll',actorId:p.actorId,rollRequestId:p.id}});}
  const row=(await db.select().from(schema.gmEncounterRun).where(eq(schema.gmEncounterRun.sessionId,sess.sessionId)))[0];assert(row);const data=structuredClone(row.data);assert.equal(data.combat.interactiveRolls?.pending.length??0,0);
  const c=data.combat.combatants.find(u=>u.id===owner.heroId),a=data.combat.combatants.find(u=>u.id===other.heroId),excluded=data.combat.combatants.find(u=>u.name==='QA Excluded Ally');assert(c&&a&&excluded);
  // Initial controlled geometry/injury only, no DB writer after cast.
  c.position={x:3,y:4};a.position={x:4,y:4};excluded.position={x:5,y:4};a.hp=Math.max(1,a.maxHp-20);data.combat.turnIndex=data.combat.initiative.findIndex(i=>i.id===c.id);c.usedStandard=c.usedMove=c.usedFullRound=false;
  await db.update(schema.gmEncounterRun).set({data}).where(eq(schema.gmEncounterRun.id,row.id));
  const entries=c.preparedEntries.filter(e=>e.spellId==='bears-endurance-mass'&&e.executable&&!e.spent);assert.equal(entries.length,2);assert(entries.every(e=>e.circle===6&&e.progressionId==='cleric'&&!e.domainRestricted));assert(c.turnUndeadRemaining>=2);
  const secondEntries=a.preparedEntries.filter(e=>e.spellId==='bears-endurance-mass'&&e.executable&&!e.spent);assert.equal(secondEntries.length,2);assert(a.turnUndeadRemaining>=2);
  fixtures.push({secondEntryIds:secondEntries.map(e=>e.entryId),width,campaignId:camp.id,sessionId:sess.sessionId,gm,owner,other,globals,casterName:c.name,allyName:a.name,excludedId:excluded.id,excludedName:excluded.name,spellName:getSpell('bears-endurance-mass').name,entryIds:entries.map(e=>e.entryId),extendFirst:width===1280});
 }
 writeFileSync(fixturePath,JSON.stringify(fixtures),{mode:0o600,flag:'wx'});console.log('Two synthetic Mesa fixtures seeded. No credentials printed.');process.exit(0);
}
const fixtures=JSON.parse(readFileSync(fixturePath,'utf8'));assert.deepEqual(fixtures.map(f=>f.width),[1280,390]);assert(fixtures.every(f=>[f.gm,f.owner,f.other].every(a=>a.email.endsWith('@example.invalid'))));
const spellId='bears-endurance-mass',spec='spell:'+spellId;
const {effectiveAbilityBreakdown}=require('../lib/rules/ability-breakdown.ts');
const get=(s,id)=>s.encounter.combat.combatants.find(c=>c.id===id),effect=c=>c.activeEffects?.find(e=>e.effectSpecId===spec);
const spent=c=>c.preparedEntries.filter(e=>e.spellId===spellId&&e.spent).map(e=>e.entryId),envelope=(s,action)=>({expectedRevision:s.revision,idempotencyKey:randomUUID(),command:{type:'combat_action',action}});
async function verifyGlobals(f){const {db}=require('../lib/db/client.ts'),schema=require('../lib/db/schema/index.ts'),{eq}=require('drizzle-orm');for(const g of f.globals)assert.equal(digest(await db.select().from(schema.character).where(eq(schema.character.id,g.id))),g.hash);}
function recipients(s,f){return [get(s,f.owner.heroId),get(s,f.other.heroId)];}
async function nextTurn(f,snap,execute,actorId){for(let i=0;i<12;i++){const s=await snap(),c=s.encounter.combat;assert.equal(c.interactiveRolls?.pending.length??0,0);const id=c.initiative[c.turnIndex].id,user=id===f.owner.heroId?f.owner.id:id===f.other.heroId?f.other.id:f.gm.id;await execute(user,envelope(s,{type:'end-turn',actorId:id}));const after=await snap();if(after.encounter.combat.initiative[after.encounter.combat.turnIndex].id===actorId)return after;}throw Error('No next caster turn');}
const receipts=c=>(c.activeEffects??[]).filter(e=>e.effectSpecId===spec).reduce((n,e)=>n+(e.conBonusHpGranted??0),0), effects=c=>(c.activeEffects??[]).filter(e=>e.effectSpecId===spec);
async function scenario(f,snap,execute,cast){
 let s=await snap();assert.equal(s.encounter.combat.initiative[s.encounter.combat.turnIndex].id,f.owner.heroId);const base=recipients(s,f).map(c=>({hp:c.hp,maxHp:c.maxHp,con:effectiveAbilityBreakdown(c,'con').score,hd:c.hitDiceCount??c.level})),excluded=get(s,f.excludedId),poolA=get(s,f.owner.heroId).turnUndeadRemaining,poolB=get(s,f.other.heroId).turnUndeadRemaining;
 const targets=[f.owner.heroId,f.other.heroId];
 const action=(actorId,entries,extended)=>({type:'cast',actorId,spellId,targetId:targets[0],targetIds:targets,preparedEntryId:entries[extended?1:0],...(extended?{metamagic:{featId:'extend-spell',paidWithDmm:true}}:{})});
 const first=await cast(s,action(f.owner.heroId,f.entryIds,f.extendFirst));s=await snap();assert.deepEqual(spent(get(s,f.owner.heroId)),[f.entryIds[f.extendFirst?1:0]]);assert.equal(get(s,f.owner.heroId).turnUndeadRemaining,poolA-(f.extendFirst?2:0));
 for(const [i,c] of recipients(s,f).entries()){const e=effect(c);assert(e);assert.equal(e.durationRounds,f.extendFirst?280:140);assert.equal(receipts(c),base[i].hd*2);assert.equal(c.hp,base[i].hp+base[i].hd*2);assert.equal(c.maxHp,base[i].maxHp+base[i].hd*2);assert.equal(effectiveAbilityBreakdown(c,'con').score,base[i].con+4);}
 assert(!effect(get(s,f.excludedId)));assert.equal(get(s,f.excludedId).hp,excluded.hp);assert.equal(get(s,f.excludedId).maxHp,excluded.maxHp);
 assert.deepEqual(await execute(f.owner.id,first.wire),first.receipt);assert.deepEqual((await snap()).encounter.combat,s.encounter.combat);
 s=await nextTurn(f,snap,execute,f.other.heroId);const before=recipients(s,f).map(c=>({hp:c.hp,maxHp:c.maxHp,own:structuredClone(effect(c))}));
 const second=await cast(s,action(f.other.heroId,f.secondEntryIds,!f.extendFirst));s=await snap();assert.deepEqual(spent(get(s,f.other.heroId)),[f.secondEntryIds[!f.extendFirst?1:0]]);assert.equal(get(s,f.other.heroId).turnUndeadRemaining,poolB-(!f.extendFirst?2:0));
 for(const [i,c] of recipients(s,f).entries()){const all=effects(c);assert.equal(all.length,2);const a=all.find(e=>e.sourceActorId===f.owner.heroId),b=all.find(e=>e.sourceActorId===f.other.heroId);assert.deepEqual(a,before[i].own);assert(b);assert.equal(b.durationRounds,f.extendFirst?140:280);assert.equal(receipts(c),base[i].hd*2);assert.equal(c.hp,before[i].hp);assert.equal(c.maxHp,before[i].maxHp);assert.equal(effectiveAbilityBreakdown(c,'con').score,base[i].con+4);}
 assert(!effect(get(s,f.excludedId)));assert.equal(get(s,f.excludedId).hp,excluded.hp);assert.deepEqual(await execute(f.other.id,second.wire),second.receipt);assert.deepEqual((await snap()).encounter.combat,s.encounter.combat);await verifyGlobals(f);
 console.log('PASS Mesa Mass CON',f.width,f.extendFirst?'A extended→B normal':'A normal→B extended','2 selected, third excluded, two owners two exact C6 +2 turning, independent clocks, one receipt, replay');return s;
}
if(mode==='pg'){
 const store=require('../lib/server/gm-campaign/store.ts');for(const f of fixtures){const snap=()=>store.readGmSessionSnapshot(f.gm.id,f.campaignId,f.sessionId),execute=(uid,e)=>store.executeGmSessionCommand(uid,f.campaignId,f.sessionId,e);const cast=async(s,a)=>{const wire=envelope(s,a),owner=a.actorId===f.owner.heroId?f.owner:f.other,peer=owner===f.owner?f.other:f.owner;await assert.rejects(execute(peer.id,wire));assert.deepEqual((await snap()).encounter.combat,s.encounter.combat);const receipt=await execute(owner.id,wire);return {wire,receipt};};await scenario(f,snap,execute,cast);}process.exit(0);
}
const {chromium}=require('playwright-core');const browser=await chromium.launch({executablePath:process.env.CHROMIUM,headless:true,args:['--enable-unsafe-swiftshader']});
const errors=[];const until=async(fn,label,timeout=90000)=>{const end=Date.now()+timeout;while(Date.now()<end){const value=await fn();if(value)return value;await delay(250)}throw Error('Timeout: '+label)};
const json=async(page,path,method='GET',data)=>{const res=await page.request.fetch(origin+path,{method,headers:{origin},...(data?{data}:{}),timeout:45000});assert.equal(res.status(),200,path+' '+(await res.text()).slice(0,160));return res.json()};
const shot=async(page,name)=>{assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));if(process.env.QA){mkdirSync(process.env.QA,{recursive:true});await page.screenshot({path:process.env.QA+'/'+name+'.png'})}};
try{for(const f of fixtures){
 const base='/api/mesa/'+f.campaignId+'/sessoes/'+f.sessionId,url=origin+'/mesa/'+f.campaignId+'/sessao/'+f.sessionId;
 const account=async(a,width)=>{const context=await browser.newContext({viewport:{width,height:900}}),p=await context.newPage();p.setDefaultTimeout(90000);p.on('pageerror',e=>errors.push(e.message));await p.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{const s=document.createElement('style');s.textContent='nextjs-portal{display:none!important}';document.head.append(s)}));await p.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());await json(p,'/api/auth/sign-in/email','POST',{email:a.email,password:a.password});await p.goto(url,{waitUntil:'domcontentloaded',timeout:120000});return p;};
 const gm=await account(f.gm,1280),owner=await account(f.owner,f.width),other=await account(f.other,f.width),byUser=new Map([[f.gm.id,gm],[f.owner.id,owner],[f.other.id,other]]);
 const snap=()=>json(gm,base+'/snapshot'),execute=(uid,e)=>json(byUser.get(uid),base+'/commands','POST',e),button=(p,name)=>p.getByRole('button',{name}).filter({visible:true}).first();
 const cast=async(s,a)=>{const owner=a.actorId===f.owner.heroId?byUser.get(f.owner.id):byUser.get(f.other.id);await owner.reload({waitUntil:'domcontentloaded'});await button(owner,/^Magia/).click();await owner.getByRole('searchbox',{name:'Buscar magia'}).fill(f.spellName);
  let group;const groups=()=>owner.getByRole('group',{name:'Alvos múltiplos da magia'}).filter({visible:true});
  if(a.metamagic){const n=await groups().count();assert(n===1||n===2);group=groups().nth(n-1);}else{
   await button(owner,new RegExp(f.spellName,'i')).click();const picker=owner.getByLabel('Espaço preparado da magia');if(await picker.count()){await picker.selectOption(a.preparedEntryId);assert.equal(await picker.inputValue(),a.preparedEntryId);}group=groups().last();
  }
  await group.waitFor();await group.getByRole('button',{name:new RegExp(f.casterName)}).click();await group.getByRole('button',{name:new RegExp(f.allyName)}).click();
  const excluded=group.getByRole('button',{name:new RegExp(f.excludedName)});await excluded.waitFor();assert.equal(await excluded.getAttribute('aria-pressed'),'false');
  assert.deepEqual((await snap()).encounter.combat,s.encounter.combat,'selection alone does not cast');await shot(owner,'bears-'+f.width+'-'+(a.metamagic?'dmm':'normal')+'-targets');
  const wait=owner.waitForResponse(r=>r.url()===origin+base+'/commands'&&r.request().method()==='POST'&&r.request().postDataJSON()?.command?.action?.spellId===spellId);
  await group.getByRole('button',{name:/Conjurar \(2\//}).click();const response=await wait;assert.equal(response.status(),200,await response.text());const wire=response.request().postDataJSON(),receipt=await response.json(),actual=wire.command.action;assert.deepEqual(actual.targetIds,a.targetIds);assert.equal(actual.preparedEntryId,a.preparedEntryId);assert.deepEqual(actual.metamagic,a.metamagic);return {wire,receipt};
 };
 const done=await scenario(f,snap,execute,cast);await owner.reload({waitUntil:'domcontentloaded'});await other.reload({waitUntil:'domcontentloaded'});assert.deepEqual((await snap()).encounter.combat,done.encounter.combat);await shot(owner,'bears-'+f.width+'-after');await Promise.all([gm.context().close(),owner.context().close(),other.context().close()]);
if(f.width===1280)await delay(65000);
}assert.equal(errors.length,0,errors.join('\n'));}finally{await browser.close()}
