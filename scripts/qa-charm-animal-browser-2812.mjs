// QA only: real Mesa ActionBar, synthetic PostgreSQL, two independent encounters.
// Run with node --import tsx scripts/qa-charm-animal-browser-2812.mjs seed
// then start Next on BETTER_AUTH_URL and run ... browser. No cast API fallback.
// Or run ... pg on a freshly seeded independent disposable database/fixture.
// Do not run pg and browser against the same seed (slots legitimately spent).
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
const require=createRequire(import.meta.url);
const dbUrl=new URL(process.env.DATABASE_URL??'');
assert.equal(dbUrl.hostname,'127.0.0.1');assert.equal(dbUrl.pathname,'/dvinte_charm_animal_browser_qa');
assert.ok(['postgres:','postgresql:'].includes(dbUrl.protocol));
const originUrl=new URL(process.env.BETTER_AUTH_URL??'');
assert.equal(originUrl.protocol,'http:');assert.equal(originUrl.hostname,'127.0.0.1');assert.equal(originUrl.pathname,'/');
const origin=originUrl.origin;
assert.equal(process.env.GM_CAMPAIGN_ENABLED,'true');assert.ok(process.env.BETTER_AUTH_SECRET?.includes('charm-animal'));
const fixturePath=process.env.CHARM_ANIMAL_BROWSER_FIXTURE??'/tmp/dvinte-charm-animal-browser-qa.json';
assert.ok(fixturePath.startsWith('/tmp/')&&fixturePath.endsWith('.json')&&!fixturePath.includes('..'));
const mode=process.argv[2];assert.ok(['seed','pg','browser'].includes(mode));
if(mode==='seed'){
 const {generateCharacter}=require('../lib/game/generate-character.ts');
 const {getSpell}=require('../lib/rules/spells/catalog.ts');
 const {DEFAULT_GM_CAMPAIGN_SETTINGS}=require('../lib/game/gm-campaign/types.ts');
 const {auth}=require('../lib/auth.ts');const {db}=require('../lib/db/client.ts');
 const schema=require('../lib/db/schema/index.ts');const store=require('../lib/server/gm-campaign/store.ts');const {eq}=require('drizzle-orm');
 const create=async(name)=>{const email=randomUUID()+'@example.invalid',password=randomUUID()+'QA!';const {user}=await auth.api.signUpEmail({body:{name,email,password}});return {id:user.id,email,password};};
 const fixtures=[];
 for(const width of [1280,390]){
  const spellId="charm-animal",classId="druid",circle=1;
  const gm=await create('GM LV QA'),owner=await create('Cleric LV QA'),other=await create('Target LV QA');
  const cleric={...generateCharacter({classId,level:17,seed:802,raceId:'human'}),id:randomUUID(),ownerId:owner.id,name:'QA Charm Caster',baseScores:{str:14,dex:18,con:14,int:24,wis:24,cha:12},spells:[],feats:[],grimoire:{revision:1,preparedSpells:{[classId+':'+circle]:[spellId,spellId]},domainPreparedSpells:{}}};
  const fighter={...generateCharacter({classId:'fighter',level:13,seed:803,raceId:'human'}),id:randomUUID(),ownerId:other.id,name:'QA Peer'};
  await db.insert(schema.character).values([cleric,fighter].map(b=>({id:b.id,ownerId:b.ownerId,name:b.name,raceId:b.raceId,classId:b.classId,level:b.level,xp:b.xp,build:b})));
  const globalBefore=await db.select().from(schema.character).where(eq(schema.character.id,cleric.id));
  const camp=await store.createGmCampaign(gm.id,{title:'QA Lesser Rays '+width,description:'Synthetic disposable',alias:'GM',settings:{...DEFAULT_GM_CAMPAIGN_SETTINGS,fogOfWarDefaultMode:'off'}});
  await store.updateGmCampaign(gm.id,camp.id,{status:'active'});
  const invite=await store.createGmInvite(gm.id,camp.id,{expiresInHours:24,maxUses:2});
  owner.heroId=(await store.acceptGmInvite(owner.id,'Caster',invite.token,{alias:'Caster',characterId:cleric.id})).heroId;
  other.heroId=(await store.acceptGmInvite(other.id,'Target',invite.token,{alias:'Target',characterId:fighter.id})).heroId;
  assert(owner.heroId&&other.heroId);
  const units=[{unitId:'qa-lv-orc',label:'QA Charm Target',source:{kind:'srd',templateId:'wolf'},team:'monsters',position:{x:6,y:4},control:'manual'}];
  const mapRef={kind:'blank',mode:'grid',width:16,height:12};
  const draft=await store.saveGmEncounterDraft(gm.id,camp.id,{schemaVersion:1,title:'QA Rays',objective:'QA',publicDescription:'QA',mapPresetId:'blank:grid',mapRef,aiDifficulty:'adventurer',partySpawns:[{x:3,y:4},{x:3,y:5}],units});
  const pub=await store.publishGmEncounter(gm.id,camp.id,draft.id),sess=await store.openGmSession(gm.id,camp.id,{mapPresetId:'camp-night'});
  const snap=()=>store.readGmSessionSnapshot(gm.id,camp.id,sess.sessionId);
  const command=async(uid,command)=>store.executeGmSessionCommand(uid,camp.id,sess.sessionId,{expectedRevision:(await snap()).revision,idempotencyKey:randomUUID(),command});
  const actorOwners=new Map([[owner.heroId,owner.id],[other.heroId,other.id]]);
  await command(gm.id,{type:'scene_set_map',mapRef});
  await command(gm.id,{type:'scene_move_hero',heroId:owner.heroId,position:{x:3,y:4}});
  await command(gm.id,{type:'scene_move_hero',heroId:other.heroId,position:{x:3,y:5}});
  await command(gm.id,{type:'start_encounter',revisionId:pub.revisionId,seed:802});
  for(let i=0;i<30;i++){
   const state=(await snap()).encounter.combat;const pending=state.interactiveRolls?.pending.find(r=>r.status==='pending');if(!pending)break;
   await command(actorOwners.get(pending.actorId)??gm.id,{type:'combat_action',action:{type:'resolve-roll',actorId:pending.actorId,rollRequestId:pending.id}});
  }
  // Controlled pre-cast fixture, analogous to p6-rays-db.test.ts.
  // Initial HP/SR/positions are fixture metadata, not spell casts; all subsequent
  // casting, exact slot choice and turn healing go through production surfaces.
  const row=(await db.select().from(schema.gmEncounterRun).where(eq(schema.gmEncounterRun.sessionId,sess.sessionId)))[0];assert(row);
  const data=structuredClone(row.data);assert.equal(data.combat.interactiveRolls?.pending.length??0,0);
  data.combat.turnIndex=data.combat.initiative.findIndex(i=>i.id===owner.heroId);assert(data.combat.turnIndex>=0);
  const caster=data.combat.combatants.find(c=>c.id===owner.heroId),target=data.combat.combatants.find(c=>c.name==='QA Charm Target');
  caster.usedStandard=caster.usedMove=caster.usedFullRound=false;target.spellResistance=12;target.maxHp=target.hp=300;caster.position={x:3,y:4};data.combat.combatants.find(c=>c.id===other.heroId).position={x:6,y:5};assert.equal(target.team,'monsters');assert(!target.ownerId&&!target.companionMeta);assert.equal(target.kind,'monster');
  // Real PRNG: choose a seed with RM success then failed/successful Will.
  const {restoreRng,rollD20}=require('../lib/rules/dice.ts');let seed=1;for(;seed<250000;seed++){const rng=restoreRng(seed);if(rollD20(rng)===20&&rollD20(rng)===(width===1280?1:20))break;}assert(seed<250000);data.combat.rngState=seed;
  await db.update(schema.gmEncounterRun).set({data}).where(eq(schema.gmEncounterRun.id,row.id));
  const entries=caster.preparedEntries.filter(e=>e.spellId===spellId&&!e.spent);assert.equal(entries.length,2);assert(entries.every(e=>e.circle===circle&&e.progressionId===classId));
  const selected=entries[1];assert(selected);
  assert.deepEqual(await db.select().from(schema.character).where(eq(schema.character.id,cleric.id)),globalBefore);
  fixtures.push({width,campaignId:camp.id,sessionId:sess.sessionId,gm,owner,other,targetId:target.id,targetName:target.name,initialHp:target.hp,spellId,spellName:getSpell(spellId).name,expectedCharm:width===1280,selectedId:selected.entryId,entryIds:entries.map(e=>e.entryId)});
 }
 writeFileSync(fixturePath,JSON.stringify(fixtures),{mode:0o600,flag:'wx'});
 console.log('Two synthetic Mesa fixtures seeded. No credentials printed.');process.exit(0);
}
const fixtures=JSON.parse(readFileSync(fixturePath,'utf8'));assert.deepEqual(fixtures.map(f=>f.width),[1280,390]);
assert(fixtures.every(f=>[f.gm,f.owner,f.other].every(a=>a.email.endsWith('@example.invalid'))));
if(mode==='pg'){
 const store=require('../lib/server/gm-campaign/store.ts');
 for(const f of fixtures){
  const snap=()=>store.readGmSessionSnapshot(f.gm.id,f.campaignId,f.sessionId),get=(snap,id)=>snap.encounter.combat.combatants.find(c=>c.id===id);
  const execute=(uid,envelope)=>store.executeGmSessionCommand(uid,f.campaignId,f.sessionId,envelope);
  const before=await snap();const cast={expectedRevision:before.revision,idempotencyKey:randomUUID(),command:{type:'combat_action',action:{type:'cast',actorId:f.owner.heroId,targetId:f.targetId,spellId:f.spellId,preparedEntryId:f.selectedId}}};
  await assert.rejects(execute(f.other.id,cast));assert.deepEqual((await snap()).encounter.combat,before.encounter.combat);
  const receipt=await execute(f.owner.id,cast);const after=await snap();assert.equal(get(after,f.targetId).hp,f.initialHp);
  assert.deepEqual(get(after,f.owner.heroId).preparedEntries.filter(e=>e.spellId===f.spellId&&e.spent).map(e=>e.entryId),[f.selectedId]);
  const req=after.encounter.combat.interactiveRolls.pending.find(r=>r.kind==='spell-resistance'&&r.actorId===f.owner.heroId);assert(req);
  await delay(Math.max(0,req.availableAtMs-Date.now())+20);
  const roll={expectedRevision:after.revision,idempotencyKey:randomUUID(),command:{type:'combat_action',action:{type:'resolve-roll',actorId:req.actorId,rollRequestId:req.id}}};
  await assert.rejects(execute(f.other.id,roll));await assert.rejects(execute(f.gm.id,roll));assert.deepEqual((await snap()).encounter.combat,after.encounter.combat);
  const resolved=await execute(f.owner.id,roll),afterSr=await snap();
  const will=afterSr.encounter.combat.interactiveRolls.pending.find(r=>r.kind==='save'&&r.actorId===f.targetId);
  // NPC Will is actually prompted only when the encounter grants GM control;
  // if canonical automatic NPC mode applies, assert the resulting effect directly.
  let willEnvelope,willReceipt;
  if(will){assert.equal(will.authorizedController,'gm');await delay(Math.max(0,will.availableAtMs-Date.now())+20);
    willEnvelope={expectedRevision:afterSr.revision,idempotencyKey:randomUUID(),command:{type:'combat_action',action:{type:'resolve-roll',actorId:will.actorId,rollRequestId:will.id}}};
    await assert.rejects(execute(f.owner.id,willEnvelope));await assert.rejects(execute(f.other.id,willEnvelope));
    willReceipt=await execute(f.gm.id,willEnvelope);
  }
  const done=await snap(),target=get(done,f.targetId),effect=target.activeEffects?.find(e=>e.effectSpecId==='spell:charm-animal');
  assert.equal(done.encounter.combat.interactiveRolls.pending.length,0);assert.equal(Boolean(effect),f.expectedCharm);
  if(effect){assert.equal(effect.mentalInfluence.kind,'charm');assert.equal(effect.mentalInfluence.controllerActorId,f.owner.heroId);assert.equal(effect.durationRounds??effect.remainingRounds,10200);}
  assert.equal(target.team,'monsters');assert(!target.ownerId&&!target.companionMeta);assert.equal(target.hp,f.initialHp);
  assert.deepEqual(get(done,f.owner.heroId).preparedEntries.filter(e=>e.spellId===f.spellId&&e.spent).map(e=>e.entryId),[f.selectedId]);
  assert.deepEqual(await execute(f.owner.id,cast),receipt);assert.deepEqual(await execute(f.owner.id,roll),resolved);if(willEnvelope)assert.deepEqual(await execute(f.gm.id,willEnvelope),willReceipt);assert.deepEqual((await snap()).encounter.combat,done.encounter.combat);
  console.log('PASS PG Mesa Charm Animal',f.width,'exact occurrence, owner RM/ACL, NPC Will '+(will?'GM interactive':'canonical automatic'), 'charmed='+f.expectedCharm,'replay');
  if(f.expectedCharm){
    const {getLegalActions}=require('../lib/rules/combat/engine.ts');
    const uidFor=id=>id===f.owner.heroId?f.owner.id:id===f.other.heroId?f.other.id:f.gm.id;
    const command=async(uid,action)=>execute(uid,{expectedRevision:(await snap()).revision,idempotencyKey:randomUUID(),command:{type:'combat_action',action}});
    // No transfer of the NPC turn to the conjurer, even while charmed.
    for(let i=0;i<12;i++){
      const next=(await snap()).encounter.combat,pending=next.interactiveRolls.pending.find(r=>r.status==='pending');
      if(pending){await delay(Math.max(0,pending.availableAtMs-Date.now())+20);await command(uidFor(pending.actorId),{type:'resolve-roll',actorId:pending.actorId,rollRequestId:pending.id});continue;}
      const active=next.initiative[next.turnIndex].id;if(active===f.other.heroId)break;
      if(active===f.targetId)await assert.rejects(command(f.owner.id,{type:'end-turn',actorId:active}));
      await command(uidFor(active),{type:'end-turn',actorId:active});
    }
    const hostile=(await snap()).encounter.combat;assert.equal(hostile.initiative[hostile.turnIndex].id,f.other.heroId);
    const offered=getLegalActions(hostile,f.other.heroId).find(a=>a.type==='attack'&&a.targetId===f.targetId);assert(offered,'Expected legal peer attack against adjacent wolf');
    await command(f.other.id,offered);
    for(let i=0;i<12;i++){
      const next=(await snap()).encounter.combat,pending=next.interactiveRolls.pending.find(r=>r.status==='pending');if(!pending)break;
      await delay(Math.max(0,pending.availableAtMs-Date.now())+20);await command(uidFor(pending.actorId),{type:'resolve-roll',actorId:pending.actorId,rollRequestId:pending.id});
    }
    const broken=await snap();assert(!get(broken,f.targetId).activeEffects?.some(e=>e.effectSpecId==='spell:charm-animal'));assert(broken.encounter.combat.log.some(e=>e.tag==='charm-broken'));console.log('PASS real hostile peer action breaks charm, no control transfer');
  }
 }
 process.exit(0);
}
const {chromium}=require('playwright-core');const browser=await chromium.launch({executablePath:process.env.CHROMIUM,headless:true,args:['--enable-unsafe-swiftshader']});
const errors=[];const until=async(fn,label,timeout=90000)=>{const end=Date.now()+timeout;while(Date.now()<end){const value=await fn();if(value)return value;await delay(250)}throw Error('Timeout: '+label)};
const json=async(page,path,method='GET',data)=>{const res=await page.request.fetch(origin+path,{method,headers:{origin},...(data?{data}:{}),timeout:45000});assert.equal(res.status(),200,path+' '+(await res.text()).slice(0,160));return res.json()};
const shot=async(page,name)=>{assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));if(process.env.QA){mkdirSync(process.env.QA,{recursive:true});await page.screenshot({path:process.env.QA+'/'+name+'.png'})}};
try{
 for(const f of fixtures){
  const base='/api/mesa/'+f.campaignId+'/sessoes/'+f.sessionId,sessionUrl=origin+'/mesa/'+f.campaignId+'/sessao/'+f.sessionId;
  const account=async(a,width)=>{const context=await browser.newContext({viewport:{width,height:900}}),p=await context.newPage();p.setDefaultTimeout(90000);p.on('pageerror',e=>errors.push(e.message));await p.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{const s=document.createElement('style');s.textContent='nextjs-portal{display:none!important}';document.head.append(s)}));await p.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());await json(p,'/api/auth/sign-in/email','POST',{email:a.email,password:a.password});await p.goto(sessionUrl,{waitUntil:'domcontentloaded',timeout:120000});return p;};
  const gm=await account(f.gm,1280),owner=await account(f.owner,f.width),other=await account(f.other,f.width);
  const snap=p=>json(p,base+'/snapshot'),get=(s,id)=>s.encounter.combat.combatants.find(c=>c.id===id);
  const before=await snap(gm);assert.equal(get(before,f.targetId).hp,f.initialHp);
  const button=(p,name)=>p.getByRole('button',{name}).filter({visible:true}).first();
  await button(owner,/^Magia/).click();await owner.getByRole('searchbox',{name:'Buscar magia'}).fill(f.spellName);
  await button(owner,new RegExp(f.spellName,'i')).click();
  const picker=owner.getByLabel('Espaço preparado da magia');await picker.selectOption(f.selectedId);assert.equal(await picker.inputValue(),f.selectedId);
  const list=owner.getByLabel(f.width===390?'Ações contextuais e alvos':'Alvos ao alcance');
  const target=list.getByRole('button',{name:new RegExp('^Alvo: '+f.targetName)}).first();await target.waitFor();await shot(owner,f.spellId+'-'+f.width+'-target');
  const wait=owner.waitForResponse(r=>r.url()===origin+base+'/commands'&&r.request().method()==='POST'&&r.request().postDataJSON()?.command?.action?.spellId===f.spellId);
  await target.click();const response=await wait;assert.equal(response.status(),200,await response.text());
  const wire=response.request().postDataJSON(),receipt=await response.json();assert.equal(wire.command.type,'combat_action');assert.equal(wire.command.action.type,'cast');assert.equal(wire.command.action.preparedEntryId,f.selectedId);assert.equal(wire.command.action.targetId,f.targetId);
  const after=await snap(gm);assert.equal(get(after,f.targetId).hp,f.initialHp);
  const req=after.encounter.combat.interactiveRolls.pending.find(r=>r.kind==='spell-resistance'&&r.actorId===f.owner.heroId);assert(req);
  assert.deepEqual(get(after,f.owner.heroId).preparedEntries.filter(e=>e.spellId===f.spellId&&e.spent).map(e=>e.entryId),[f.selectedId]);
  await shot(owner,f.spellId+'-'+f.width+'-rm');
  const rollWait=owner.waitForResponse(r=>r.url()===origin+base+'/commands'&&r.request().postDataJSON()?.command?.action?.rollRequestId===req.id);
  await button(owner,/Rolar d20/).click();const roll=await rollWait;assert.equal(roll.status(),200,await roll.text());
  const rollWire=roll.request().postDataJSON(),rollReceipt=await roll.json();
  const afterSr=await snap(gm),will=afterSr.encounter.combat.interactiveRolls.pending.find(r=>r.kind==='save'&&r.actorId===f.targetId);
  if(will){assert.equal(will.authorizedController,'gm');await shot(gm,'charm-'+f.width+'-will');const willWait=gm.waitForResponse(r=>r.url()===origin+base+'/commands'&&r.request().postDataJSON()?.command?.action?.rollRequestId===will.id);await button(gm,/Rolar d20/).click();const willResponse=await willWait;assert.equal(willResponse.status(),200,await willResponse.text());}
  const done=await until(async()=>{const s=await snap(gm);return s.encounter.combat.interactiveRolls.pending.length===0?s:null},'charm settlement');
  const charmed=get(done,f.targetId),effect=charmed.activeEffects?.find(e=>e.effectSpecId==='spell:charm-animal');assert.equal(Boolean(effect),f.expectedCharm);if(effect){assert.equal(effect.mentalInfluence.kind,'charm');assert.equal(effect.mentalInfluence.controllerActorId,f.owner.heroId);assert.equal(effect.durationRounds??effect.remainingRounds,10200);}
  assert.equal(charmed.team,'monsters');assert(!charmed.ownerId&&!charmed.companionMeta);assert.equal(charmed.hp,f.initialHp);
  assert.deepEqual(get(done,f.owner.heroId).preparedEntries.filter(e=>e.spellId===f.spellId&&e.spent).map(e=>e.entryId),[f.selectedId]);
  assert.deepEqual(await json(owner,base+'/commands','POST',wire),receipt);assert.deepEqual(await json(owner,base+'/commands','POST',rollWire),rollReceipt);assert.deepEqual((await snap(gm)).encounter.combat,done.encounter.combat);
  await owner.reload({waitUntil:'domcontentloaded'});assert.deepEqual((await snap(gm)).encounter.combat,done.encounter.combat);await shot(owner,'charm-'+f.width+'-settled');
  console.log('PASS Mesa real UI',f.width,f.spellId,'one exact slot, RM manual, NPC Will '+(will?'GM interactive':'automatic'),'charmed='+f.expectedCharm,'reload/replay stable');
  await Promise.all([owner.context().close(),other.context().close(),gm.context().close()]);
 }
 assert.equal(errors.length,0,errors.join('\n'));
}finally{await browser.close()}
