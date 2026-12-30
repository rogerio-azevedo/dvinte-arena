// QA only: real Mesa ActionBar, synthetic PostgreSQL, four independent encounters.
// Run with node --import tsx scripts/qa-magic-circle-browser-2812.mjs seed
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
assert.equal(dbUrl.hostname,'127.0.0.1');assert.equal(dbUrl.pathname,'/dvinte_magic_circle_browser_qa');
assert.ok(['postgres:','postgresql:'].includes(dbUrl.protocol));
const originUrl=new URL(process.env.BETTER_AUTH_URL??'');
assert.equal(originUrl.protocol,'http:');assert.equal(originUrl.hostname,'127.0.0.1');assert.equal(originUrl.pathname,'/');
const origin=originUrl.origin;
assert.equal(process.env.GM_CAMPAIGN_ENABLED,'true');assert.ok(process.env.BETTER_AUTH_SECRET?.includes('magic-circle'));
const fixturePath=process.env.MAGIC_CIRCLE_BROWSER_FIXTURE??'/tmp/dvinte-magic-circle-browser-qa.json';
assert.ok(fixturePath.startsWith('/tmp/')&&fixturePath.endsWith('.json')&&!fixturePath.includes('..'));
const digest=v=>createHash('sha256').update(JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x)).digest('hex');
const mode=process.argv[2];assert.ok(['seed','pg','browser'].includes(mode));
if(mode==='seed'){
 const {generateCharacter}=require('../lib/game/generate-character.ts');
 const {getSpell}=require('../lib/rules/spells/catalog.ts');
 const {DEFAULT_GM_CAMPAIGN_SETTINGS}=require('../lib/game/gm-campaign/types.ts');
 const {auth}=require('../lib/auth.ts');const {db}=require('../lib/db/client.ts');
 const schema=require('../lib/db/schema/index.ts');const store=require('../lib/server/gm-campaign/store.ts');const {eq}=require('drizzle-orm');
 const create=async(name)=>{const email=randomUUID()+'@example.invalid',password=randomUUID()+'QA!';const {user}=await auth.api.signUpEmail({body:{name,email,password}});return {id:user.id,email,password};};
 const fixtures=[];
 for(const spellId of ["magic-circle-against-evil","magic-circle-against-chaos"])for(const width of [1280,390]){
  const classId="cleric",circle=3;
  const gm=await create('GM LV QA'),owner=await create('Cleric LV QA'),other=await create('Target LV QA');
  const cleric={...generateCharacter({classId,level:17,seed:802,raceId:'human'}),id:randomUUID(),ownerId:owner.id,name:'QA Circle Caster',baseScores:{str:14,dex:18,con:14,int:24,wis:24,cha:12},spells:[],feats:[],alignment:'NB',deityId:'pelor',domains:['domain:sun','domain:protection'],grimoire:{revision:1,preparedSpells:{'cleric:3':[spellId,spellId]},domainPreparedSpells:{}}};
  const fighter={...generateCharacter({classId:'fighter',level:13,seed:803,raceId:'human'}),id:randomUUID(),ownerId:other.id,name:'QA Peer'};
  await db.insert(schema.character).values([cleric,fighter].map(b=>({id:b.id,ownerId:b.ownerId,name:b.name,raceId:b.raceId,classId:b.classId,level:b.level,xp:b.xp,build:b})));
  const globalBefore=await db.select().from(schema.character).where(eq(schema.character.id,cleric.id));
  const camp=await store.createGmCampaign(gm.id,{title:'QA Lesser Circle '+width,description:'Synthetic disposable',alias:'GM',settings:{...DEFAULT_GM_CAMPAIGN_SETTINGS,fogOfWarDefaultMode:'off'}});
  await store.updateGmCampaign(gm.id,camp.id,{status:'active'});
  const invite=await store.createGmInvite(gm.id,camp.id,{expiresInHours:24,maxUses:2});
  owner.heroId=(await store.acceptGmInvite(owner.id,'Caster',invite.token,{alias:'Caster',characterId:cleric.id})).heroId;
  other.heroId=(await store.acceptGmInvite(other.id,'Target',invite.token,{alias:'Target',characterId:fighter.id})).heroId;
  assert(owner.heroId&&other.heroId);
  const units=[{unitId:'qa-lv-orc',label:'QA Circle Attacker',source:{kind:'srd',templateId:'orc'},team:'monsters',position:{x:5,y:5},control:'manual'}];
  const mapRef={kind:'blank',mode:'grid',width:16,height:12};
  const draft=await store.saveGmEncounterDraft(gm.id,camp.id,{schemaVersion:1,title:'QA Circle',objective:'QA',publicDescription:'QA',mapPresetId:'blank:grid',mapRef,aiDifficulty:'adventurer',partySpawns:[{x:3,y:4},{x:5,y:4}],units});
  const pub=await store.publishGmEncounter(gm.id,camp.id,draft.id),sess=await store.openGmSession(gm.id,camp.id,{mapPresetId:'camp-night'});
  const snap=()=>store.readGmSessionSnapshot(gm.id,camp.id,sess.sessionId);
  const command=async(uid,command)=>store.executeGmSessionCommand(uid,camp.id,sess.sessionId,{expectedRevision:(await snap()).revision,idempotencyKey:randomUUID(),command});
  const actorOwners=new Map([[owner.heroId,owner.id],[other.heroId,other.id]]);
  await command(gm.id,{type:'scene_set_map',mapRef});
  await command(gm.id,{type:'scene_move_hero',heroId:owner.heroId,position:{x:3,y:4}});
  await command(gm.id,{type:'scene_move_hero',heroId:other.heroId,position:{x:5,y:4}});
  await command(gm.id,{type:'start_encounter',revisionId:pub.revisionId,seed:802});
  for(let i=0;i<30;i++){
   const state=(await snap()).encounter.combat;const pending=state.interactiveRolls?.pending.find(r=>r.status==='pending');if(!pending)break;
   await command(actorOwners.get(pending.actorId)??gm.id,{type:'combat_action',action:{type:'resolve-roll',actorId:pending.actorId,rollRequestId:pending.id}});
  }
  // Controlled initial positions and wall BEFORE actual cast. No staging after
  // cast. Open desktop, opaque wall mobile; real map/AMF dynamics separately
  // proven by engine tests, not falsely claimed as a Mesa command here.
  const row=(await db.select().from(schema.gmEncounterRun).where(eq(schema.gmEncounterRun.sessionId,sess.sessionId)))[0];assert(row);
  const data=structuredClone(row.data);assert.equal(data.combat.interactiveRolls?.pending.length??0,0);
  data.combat.turnIndex=data.combat.initiative.findIndex(i=>i.id===owner.heroId);assert(data.combat.turnIndex>=0);
  const caster=data.combat.combatants.find(c=>c.id===owner.heroId),peer=data.combat.combatants.find(c=>c.id===other.heroId),target=data.combat.combatants.find(c=>c.name==='QA Circle Attacker');
  // The encounter spawn order is member-ID dependent. Assign distinct initial
  // positions by bound hero ID before any real cast, rather than assuming the
  // first party spawn belongs to this player. No postcast staging.
  assert(caster&&peer&&target);caster.position={x:3,y:4};peer.position={x:5,y:4};target.position={x:5,y:5};
  caster.usedStandard=caster.usedMove=caster.usedFullRound=false;target.alignment='CM';target.spellResistance=0;
  data.combat.map={...data.combat.map,walls:width===390?['4,4']:[]};
  await db.update(schema.gmEncounterRun).set({data}).where(eq(schema.gmEncounterRun.id,row.id));
  const entries=caster.preparedEntries.filter(e=>e.spellId===spellId&&!e.spent);assert.equal(entries.length,2);assert(entries.every(e=>e.circle===circle&&e.progressionId===classId&&!e.domainRestricted));
  const selected=entries[1];assert(selected);
  assert.deepEqual(await db.select().from(schema.character).where(eq(schema.character.id,cleric.id)),globalBefore);
  fixtures.push({width,campaignId:camp.id,sessionId:sess.sessionId,gm,owner,other,targetId:caster.id,targetName:caster.name,attackerId:target.id,spellId,spellName:getSpell(spellId).name,selectedId:selected.entryId,entryIds:entries.map(e=>e.entryId),expectedAura:width===390?0:2,casterGlobalId:cleric.id,globalHash:digest(globalBefore)});
 }
 writeFileSync(fixturePath,JSON.stringify(fixtures),{mode:0o600,flag:'wx'});
 console.log('Four synthetic Mesa fixtures seeded. No credentials printed.');process.exit(0);
}
const fixtures=JSON.parse(readFileSync(fixturePath,'utf8'));assert.deepEqual(fixtures.map(f=>f.width),[1280,390,1280,390]);
assert(fixtures.every(f=>[f.gm,f.owner,f.other].every(a=>a.email.endsWith('@example.invalid'))));
const {combatantAcBreakdown,combatantAcFast,magicCircleEvilBonusForCombatant}=require('../lib/rules/stat-breakdowns.ts');
const {effectiveSaveBreakdown}=require('../lib/rules/checks.ts');
const {getLegalActions}=require('../lib/rules/combat/engine.ts');
const get=(snap,id)=>snap.encounter.combat.combatants.find(c=>c.id===id);
async function verifyGlobal(f){const {db}=require('../lib/db/client.ts'),schema=require('../lib/db/schema/index.ts'),{eq}=require('drizzle-orm');assert.equal(digest(await db.select().from(schema.character).where(eq(schema.character.id,f.casterGlobalId))),f.globalHash);}
function verifyWard(snap,f){
 const c=get(snap,f.owner.heroId),effect=c.activeEffects?.find(e=>e.effectSpecId==='spell:'+f.spellId);assert(effect);assert.equal(effect.casterLevel,17);assert.equal(effect.durationRounds,1700);
 assert.deepEqual(c.preparedEntries.filter(e=>e.spellId===f.spellId&&e.spent).map(e=>e.entryId),[f.selectedId]);
 const p=get(snap,f.other.heroId),source=get(snap,f.attackerId),combat=snap.encounter.combat;assert.equal(magicCircleEvilBonusForCombatant(combat,p,source),f.expectedAura);
 // Non-ally creature on another team (Orc at 5,5 = 10 ft from 3,4) is also covered when LoE is clear, blocked by wall 4,4.
 assert.equal(magicCircleEvilBonusForCombatant(combat,source,source),f.expectedAura);
 const ac=kind=>combatantAcFast(p,source,kind,0,{state:combat});const baseline=structuredClone(combat);baseline.combatants.find(c=>c.id===f.owner.heroId).activeEffects=baseline.combatants.find(c=>c.id===f.owner.heroId).activeEffects.filter(e=>e.effectSpecId!=='spell:'+f.spellId);
 for(const kind of ['normal','touch','flat'])assert.equal(ac(kind)-combatantAcFast(p,source,kind,0,{state:baseline}),f.expectedAura);
 const sheetContextual=combatantAcBreakdown(p,null,'normal',0,{state:combat}).contextual.some(entry=>entry.sourceEffectId===effect.id&&entry.value===2&&entry.bonusType==='deflection');
 assert.equal(sheetContextual,f.expectedAura===2);
 for(const saveType of ['fort','ref','will']){const tr=effectiveSaveBreakdown(p,saveType,{magicCircleEvilBonus:magicCircleEvilBonusForCombatant(combat,p,source)}).total;assert.equal(tr-effectiveSaveBreakdown(p,saveType,{}).total,f.expectedAura);}
 return effect;
}
async function attackAfterCast(f,snap,execute){
 for(let i=0;i<8;i++){
  const s=await snap(),c=s.encounter.combat;assert.equal(c.interactiveRolls?.pending.length??0,0);const actorId=c.initiative[c.turnIndex].id;
  if(actorId===f.attackerId){
   const a=getLegalActions(c,actorId).find(a=>a.type==='attack'&&a.targetId===f.other.heroId);assert(a,'actual legal NPC attack');
   const before=s.encounter.combat.log.length;
   await execute(f.gm.id,{expectedRevision:s.revision,idempotencyKey:randomUUID(),command:{type:'combat_action',action:a}});
   const after=await snap(),hit=after.encounter.combat.log.slice(before).find(e=>(e.type==='hit'||e.type==='miss')&&e.actorId===actorId&&e.targetId===f.other.heroId);assert(hit,'real attack log');
   // Engine projection may add cover/flat-footed; use the actual base state
   // and exact modifier source instead of fabricating a die or result.
   const defender=get(s,f.other.heroId),attacker=get(s,actorId),kind=['touch','ranged-touch'].includes(hit.attackKind)?'touch':'normal',attackRange=['ranged','ranged-touch'].includes(hit.attackKind)?'ranged':'melee';
   assert.equal(magicCircleEvilBonusForCombatant(c,defender,attacker),f.expectedAura);
   assert.equal(hit.dc,combatantAcFast(defender,attacker,kind,hit.cover??0,{state:c,attackRange}));
   const unwarded=structuredClone(c);unwarded.combatants.find(u=>u.id===f.owner.heroId).activeEffects=unwarded.combatants.find(u=>u.id===f.owner.heroId).activeEffects.filter(e=>e.effectSpecId!=='spell:'+f.spellId);
   assert.equal(hit.dc-combatantAcFast(defender,attacker,kind,hit.cover??0,{state:unwarded,attackRange}),f.expectedAura);
   verifyWard(after,f);return {after,hit};
  }
  await execute(actorId===f.owner.heroId?f.owner.id:actorId===f.other.heroId?f.other.id:f.gm.id,{expectedRevision:s.revision,idempotencyKey:randomUUID(),command:{type:'combat_action',action:{type:'end-turn',actorId}}});
 }
 throw Error('NPC did not receive turn');
}
if(mode==='pg'){
 const store=require('../lib/server/gm-campaign/store.ts');
 for(const f of fixtures){
  const snap=()=>store.readGmSessionSnapshot(f.gm.id,f.campaignId,f.sessionId);
  const execute=(uid,envelope)=>store.executeGmSessionCommand(uid,f.campaignId,f.sessionId,envelope);
  const before=await snap();const cast={expectedRevision:before.revision,idempotencyKey:randomUUID(),command:{type:'combat_action',action:{type:'cast',actorId:f.owner.heroId,targetId:f.targetId,spellId:f.spellId,preparedEntryId:f.selectedId}}};
  await assert.rejects(execute(f.other.id,cast));assert.deepEqual((await snap()).encounter.combat,before.encounter.combat);
  const receipt=await execute(f.owner.id,cast);const after=await snap();verifyWard(after,f);assert.equal(after.encounter.combat.interactiveRolls?.pending.length??0,0);
  assert.deepEqual(await execute(f.owner.id,cast),receipt);assert.deepEqual((await snap()).encounter.combat,after.encounter.combat);
  const result=await attackAfterCast(f,snap,execute);assert.deepEqual((await snap()).encounter.combat,result.after.encounter.combat);await verifyGlobal(f);
  console.log('PASS PG Mesa',f.spellId,f.width,'exact occurrence, ACL, wall aura CA/TR',f.expectedAura,'actual NPC attack',result.hit.dc,'replay');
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
  const snap=p=>json(p,base+'/snapshot');
  const before=await snap(gm);assert(!get(before,f.targetId).activeEffects?.some(e=>e.effectSpecId==='spell:'+f.spellId));
  const denied=await other.request.fetch(origin+base+'/commands',{method:'POST',headers:{origin},data:{expectedRevision:before.revision,idempotencyKey:randomUUID(),command:{type:'combat_action',action:{type:'cast',actorId:f.owner.heroId,targetId:f.targetId,spellId:f.spellId,preparedEntryId:f.selectedId}}},timeout:45000});
  assert.ok(denied.status()>=400&&denied.status()<500,'peer ACL rejection expected, got '+denied.status());
  assert.deepEqual((await snap(gm)).encounter.combat,before.encounter.combat);
  const button=(p,name)=>p.getByRole('button',{name}).filter({visible:true}).first();
  await button(owner,/^Magia/).click();await owner.getByRole('searchbox',{name:'Buscar magia'}).fill(f.spellName);
  await button(owner,new RegExp(f.spellName,'i')).click();
  const picker=owner.getByLabel('Espaço preparado da magia');await picker.selectOption(f.selectedId);assert.equal(await picker.inputValue(),f.selectedId);
  const list=owner.getByLabel(f.width===390?'Ações contextuais e alvos':'Alvos ao alcance');
  const target=list.getByRole('button',{name:new RegExp('^Alvo: '+f.targetName)}).first();await target.waitFor();await shot(owner,f.spellId+'-'+f.width+'-target');
  const wait=owner.waitForResponse(r=>r.url()===origin+base+'/commands'&&r.request().method()==='POST'&&r.request().postDataJSON()?.command?.action?.spellId===f.spellId);
  await target.click();const response=await wait;assert.equal(response.status(),200,await response.text());
  const wire=response.request().postDataJSON(),receipt=await response.json();assert.equal(wire.command.type,'combat_action');assert.equal(wire.command.action.type,'cast');assert.equal(wire.command.action.preparedEntryId,f.selectedId);assert.equal(wire.command.action.targetId,f.targetId);
  const after=await snap(gm);verifyWard(after,f);assert.equal(after.encounter.combat.interactiveRolls?.pending.length??0,0);
  assert.deepEqual(await json(owner,base+'/commands','POST',wire),receipt);assert.deepEqual((await snap(gm)).encounter.combat,after.encounter.combat);
  await owner.reload({waitUntil:'domcontentloaded'});await other.reload({waitUntil:'domcontentloaded'});verifyWard(await snap(gm),f);await shot(owner,f.spellId+'-'+f.width+'-settled');
  const byUser=new Map([[f.owner.id,owner],[f.other.id,other],[f.gm.id,gm]]);
  const result=await attackAfterCast(f,()=>snap(gm),(uid,envelope)=>json(byUser.get(uid),base+'/commands','POST',envelope));
  await until(async()=>{const s=await snap(gm);return s.encounter.combat.log.length>=result.after.encounter.combat.log.length},'NPC attack');
  verifyWard(await snap(gm),f);await verifyGlobal(f);await shot(other,f.spellId+'-'+f.width+'-after-attack');
  console.log('PASS Mesa UI',f.width,f.spellId,'exact slot, cast, wall CA/TR aura',f.expectedAura,'NPC attack',result.hit.dc,'reload/replay');
  await Promise.all([owner.context().close(),other.context().close(),gm.context().close()]);
 }
 assert.equal(errors.length,0,errors.join('\n'));
}finally{await browser.close()}
process.exit(0);
