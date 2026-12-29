// QA only: real Mesa ActionBar, synthetic PostgreSQL, two independent encounters.
// Run with node --import tsx scripts/qa-defensive-amf-browser-2812.mjs seed
// then start Next on BETTER_AUTH_URL and run ... browser. Casts use the ActionBar;
// movement and turn advancement use the ordinary authenticated command route.
// Or run ... pg on a freshly seeded independent disposable database/fixture.
// Do not run pg and browser against the same seed (slots legitimately spent).
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
const require=createRequire(import.meta.url);
const dbUrl=new URL(process.env.DATABASE_URL??'');
assert.equal(dbUrl.hostname,'127.0.0.1');assert.equal(dbUrl.pathname,'/dvinte_defensive_amf_browser_qa');
assert.ok(['postgres:','postgresql:'].includes(dbUrl.protocol));
const originUrl=new URL(process.env.BETTER_AUTH_URL??'');
assert.equal(originUrl.protocol,'http:');assert.equal(originUrl.hostname,'127.0.0.1');assert.equal(originUrl.pathname,'/');
const origin=originUrl.origin;
assert.equal(process.env.GM_CAMPAIGN_ENABLED,'true');assert.ok(process.env.BETTER_AUTH_SECRET?.includes('defensive-amf'));
const fixturePath=process.env.DEFENSIVE_AMF_BROWSER_FIXTURE??'/tmp/dvinte-defensive-amf-browser-qa.json';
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
 for(const width of (process.env.QA_WIDTH?[Number(process.env.QA_WIDTH)]:[1280,390])){
  assert([1280,390].includes(width));
  const gm=await create('GM Flight QA'),owner=await create('Haste QA'),other=await create('AMF QA');
  const build=(a,spell,circle)=>({...generateCharacter({classId:'wizard',level:17,seed:802,raceId:'human'}),id:randomUUID(),ownerId:a.id,name:'QA '+spell,alignment:'NB',baseScores:{str:12,dex:14,con:14,int:24,wis:12,cha:12},spells:[],feats:[],grimoire:{revision:1,preparedSpells:{['wizard:'+circle]:[spell,spell]},domainPreparedSpells:{}}});
  const haste={...generateCharacter({classId:'cleric',level:13,seed:802,raceId:'human'}),id:randomUUID(),ownerId:owner.id,name:'QA Defensive Cleric',alignment:'NB',deityId:'pelor',domains:['domain:sun','domain:healing'],baseScores:{str:14,dex:14,con:14,int:12,wis:24,cha:14},spells:[],feats:['extend-spell'],armorId:'chain-shirt',shieldId:'heavy-steel',gear:{},weaponId:'mace',grimoire:{revision:1,preparedSpells:{'cleric:4':['magic-vestment','magic-vestment'],'cleric:5':['luminous-armor-greater']},preparedMetamagic:{'cleric:4':[0,1].map(()=>({spellId:'magic-vestment',featId:'extend-spell',nativeCircle:3})),'cleric:5':[{spellId:'luminous-armor-greater',featId:'extend-spell',nativeCircle:4}]},domainPreparedSpells:{}}},amf=build(other,'antimagic-field',6);
  await db.insert(schema.character).values([haste,amf].map(b=>({id:b.id,ownerId:b.ownerId,name:b.name,raceId:b.raceId,classId:b.classId,level:b.level,xp:b.xp,build:b})));
  const globals=[];for(const b of [haste,amf])globals.push({id:b.id,hash:digest(await db.select().from(schema.character).where(eq(schema.character.id,b.id)))});
  const camp=await store.createGmCampaign(gm.id,{title:'QA Natural Flight '+width,description:'Synthetic disposable',alias:'GM',settings:{...DEFAULT_GM_CAMPAIGN_SETTINGS,fogOfWarDefaultMode:'off'}});
  await store.updateGmCampaign(gm.id,camp.id,{status:'active'});
  const invite=await store.createGmInvite(gm.id,camp.id,{expiresInHours:24,maxUses:2});
  owner.heroId=(await store.acceptGmInvite(owner.id,'Haste',invite.token,{alias:'Haste',characterId:haste.id})).heroId;
  other.heroId=(await store.acceptGmInvite(other.id,'AMF',invite.token,{alias:'AMF',characterId:amf.id})).heroId;
  assert(owner.heroId&&other.heroId);
  const units=[{unitId:'qa-flight-bat',label:'QA Natural Bat',source:{kind:'srd',templateId:'dire-bat'},team:'party',position:{x:4,y:4},control:'manual'},{unitId:'qa-flight-orc',label:'QA Opponent',source:{kind:'srd',templateId:'orc'},team:'monsters',position:{x:12,y:9},control:'manual'}];
  const mapRef={kind:'blank',mode:'grid',width:16,height:12};
  const draft=await store.saveGmEncounterDraft(gm.id,camp.id,{schemaVersion:1,title:'QA Natural Flight',objective:'QA',publicDescription:'QA',mapPresetId:'blank:grid',mapRef,aiDifficulty:'adventurer',partySpawns:[{x:2,y:4},{x:6,y:4}],units});
  const pub=await store.publishGmEncounter(gm.id,camp.id,draft.id),sess=await store.openGmSession(gm.id,camp.id,{mapPresetId:'camp-night'});
  const snap=()=>store.readGmSessionSnapshot(gm.id,camp.id,sess.sessionId);
  const command=async(uid,command)=>store.executeGmSessionCommand(uid,camp.id,sess.sessionId,{expectedRevision:(await snap()).revision,idempotencyKey:randomUUID(),command});
  const actorOwners=new Map([[owner.heroId,owner.id],[other.heroId,other.id]]);
  await command(gm.id,{type:'scene_set_map',mapRef});await command(gm.id,{type:'scene_move_hero',heroId:owner.heroId,position:{x:2,y:4}});await command(gm.id,{type:'scene_move_hero',heroId:other.heroId,position:{x:6,y:4}});
  await command(gm.id,{type:'start_encounter',revisionId:pub.revisionId,seed:802});
  for(let i=0;i<30;i++){const state=(await snap()).encounter.combat,p=state.interactiveRolls?.pending.find(r=>r.status==='pending');if(!p)break;await command(actorOwners.get(p.actorId)??gm.id,{type:'combat_action',action:{type:'resolve-roll',actorId:p.actorId,rollRequestId:p.id}});}
  const row=(await db.select().from(schema.gmEncounterRun).where(eq(schema.gmEncounterRun.sessionId,sess.sessionId)))[0];assert(row);
  const data=structuredClone(row.data);assert.equal(data.combat.interactiveRolls?.pending.length??0,0);
  const h=data.combat.combatants.find(c=>c.id===owner.heroId),a=data.combat.combatants.find(c=>c.id===other.heroId),bat=data.combat.combatants.find(c=>c.name==='QA Natural Bat');assert(h&&a&&bat);
  // Bound-ID initial fixture only, no direct writes after any cast or movement.
  h.position={x:5,y:3};a.position={x:8,y:3};bat.position={x:12,y:5};h.flatFooted=false;assert.equal(bat.flySpeed,40);assert.equal(bat.flyManeuverability,'good');assert.equal(bat.kind,'monster');assert.equal(data.unitControl[bat.id],'manual');
  data.combat.turnIndex=data.combat.initiative.findIndex(i=>i.id===owner.heroId);assert(data.combat.turnIndex>=0);
  h.usedStandard=h.usedMove=h.usedFullRound=false;
  await db.update(schema.gmEncounterRun).set({data}).where(eq(schema.gmEncounterRun.id,row.id));
  const pick=(unit,id,circle)=>{const entries=unit.preparedEntries.filter(e=>e.spellId===id&&!e.spent&&e.executable);assert.equal(entries.length,2);assert(entries.every(e=>e.circle===circle&&e.progressionId==='wizard'&&!e.domainRestricted));return entries[1].entryId;};
  fixtures.push({width,campaignId:camp.id,sessionId:sess.sessionId,gm,owner,other,batId:bat.id,batName:bat.name,ownerName:h.name,luminousEntry:h.preparedEntries.find(e=>e.spellId==='luminous-armor-greater'&&e.executable).entryId,vestmentEntries:h.preparedEntries.filter(e=>e.spellId==='magic-vestment'&&e.executable).map(e=>e.entryId),amfEntry:pick(a,'antimagic-field',6),luminousName:getSpell('luminous-armor-greater').name,vestmentName:getSpell('magic-vestment').name,amfName:getSpell('antimagic-field').name,globals});
 }
 writeFileSync(fixturePath,JSON.stringify(fixtures),{mode:0o600,flag:'wx'});console.log(fixtures.length+' synthetic Mesa fixture(s) seeded. No credentials printed.');process.exit(0);
}
const fixtures=JSON.parse(readFileSync(fixturePath,'utf8'));assert.deepEqual(fixtures.map(f=>f.width),process.env.QA_WIDTH?[Number(process.env.QA_WIDTH)]:[1280,390]);assert(fixtures.every(f=>[f.gm,f.owner,f.other].every(a=>a.email.endsWith('@example.invalid'))));
const get=(s,id)=>s.encounter.combat.combatants.find(c=>c.id===id);
const envelope=(s,action)=>({expectedRevision:s.revision,idempotencyKey:randomUUID(),command:{type:'combat_action',action}});
async function verifyGlobals(f){const {db}=require('../lib/db/client.ts'),schema=require('../lib/db/schema/index.ts'),{eq}=require('drizzle-orm');for(const g of f.globals)assert.equal(digest(await db.select().from(schema.character).where(eq(schema.character.id,g.id))),g.hash);}
async function advanceTo(f,snap,execute,id){for(let i=0;i<12;i++){const s=await snap(),c=s.encounter.combat;assert.equal(c.interactiveRolls?.pending.length??0,0);const actor=c.initiative[c.turnIndex].id;if(actor===id)return s;const user=actor===f.owner.heroId?f.owner.id:actor===f.other.heroId?f.other.id:f.gm.id;await execute(user,envelope(s,{type:'end-turn',actorId:actor}));}throw Error('Target actor turn not reached');}
const {publicAc}=require('../lib/rules/combat/engine.ts');
const {activeEffectMeleeAttackerPenalty}=require('../lib/rules/combat/monster-specials.ts');
const ids=['spell:luminous-armor-greater','spell:magic-vestment:armor','spell:magic-vestment:shield'];
const effects=(s,f)=>get(s,f.owner.heroId).activeEffects.filter(e=>ids.includes(e.effectSpecId));
async function scenario(f,snap,execute,cast,sheet){
 let s=await snap();const initial=get(s,f.owner.heroId),baseAc=publicAc(initial,s.encounter.combat);assert.equal(f.vestmentEntries.length,2);
 for(const [spellId,entry] of [['luminous-armor-greater',f.luminousEntry],...f.vestmentEntries.map(e=>['magic-vestment',e])]){
   s=await advanceTo(f,snap,execute,f.owner.heroId);
   const action={type:'cast',actorId:f.owner.heroId,targetId:f.owner.heroId,spellId,preparedEntryId:entry};
   const receipt=await cast(f.owner.id,s,action);s=await snap();
   assert(get(s,f.owner.heroId).preparedEntries.find(e=>e.entryId===entry).spent);assert.deepEqual(await execute(f.owner.id,receipt.wire),receipt.receipt);
   await execute(f.owner.id,envelope(s,{type:'end-turn',actorId:f.owner.heroId}));
 }
 s=await snap();assert.deepEqual(effects(s,f).map(e=>e.effectSpecId).sort(),[...ids].sort());
 const outside=publicAc(get(s,f.owner.heroId),s.encounter.combat);assert(outside>baseAc);
 assert.equal(activeEffectMeleeAttackerPenalty(get(s,f.owner.heroId),s.encounter.combat),-4);
 s=await advanceTo(f,snap,execute,f.other.heroId);
 const a={type:'cast',actorId:f.other.heroId,targetId:f.other.heroId,spellId:'antimagic-field',preparedEntryId:f.amfEntry};await cast(f.other.id,s,a);
 s=await advanceTo(f,snap,execute,f.owner.heroId);
 const before=effects(s,f);const move=async(x)=>{await execute(f.owner.id,envelope(s,{type:'move',actorId:f.owner.heroId,path:[{x,y:3}],destination:{x,y:3}}));s=await snap();};
 await move(6);assert.equal(get(s,f.owner.heroId).position.x,6);assert.equal(publicAc(get(s,f.owner.heroId),s.encounter.combat),baseAc);assert.equal(activeEffectMeleeAttackerPenalty(get(s,f.owner.heroId),s.encounter.combat),0);assert.deepEqual(effects(s,f),before);
 await sheet?.(true);
 const wall=structuredClone(s.encounter.combat);wall.map.walls=['7,3'];assert.equal(publicAc(wall.combatants.find(c=>c.id===f.owner.heroId),wall),outside);
 await execute(f.owner.id,envelope(s,{type:'end-turn',actorId:f.owner.heroId}));s=await advanceTo(f,snap,execute,f.owner.heroId);
 await move(5);assert.equal(publicAc(get(s,f.owner.heroId),s.encounter.combat),outside);assert.equal(activeEffectMeleeAttackerPenalty(get(s,f.owner.heroId),s.encounter.combat),-4);assert.deepEqual(effects(s,f).map(e=>e.id),before.map(e=>e.id));await sheet?.(false);
 await verifyGlobals(f);console.log('PASS Mesa defensive AMF',f.width,'three exact slots, CA and glare suppression, wall LoE, reload/exit, same effect IDs');return s;
}
if(mode==='pg'){
 const store=require('../lib/server/gm-campaign/store.ts');
 for(const f of fixtures){const snap=()=>store.readGmSessionSnapshot(f.gm.id,f.campaignId,f.sessionId),execute=(uid,e)=>store.executeGmSessionCommand(uid,f.campaignId,f.sessionId,e);
  const cast=async(uid,s,a)=>{const wire=envelope(s,a),receipt=await execute(uid,wire);return {wire,receipt};};
  await scenario(f,snap,execute,cast);
 }process.exit(0);
}
const {chromium}=require('playwright-core');const browser=await chromium.launch({executablePath:process.env.CHROMIUM,headless:true,args:['--enable-unsafe-swiftshader']});
const errors=[];
const json=async(page,path,method='GET',data)=>{const res=await page.request.fetch(origin+path,{method,headers:{origin},...(data?{data}:{}),timeout:45000});assert.equal(res.status(),200,path+' '+(await res.text()).slice(0,160));return res.json()};
const shot=async(page,name)=>{assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));if(process.env.QA){mkdirSync(process.env.QA,{recursive:true});await page.screenshot({path:process.env.QA+'/'+name+'.png'})}};
try{for(const f of fixtures){
 const base='/api/mesa/'+f.campaignId+'/sessoes/'+f.sessionId,url=origin+'/mesa/'+f.campaignId+'/sessao/'+f.sessionId;
 const account=async(a)=>{const context=await browser.newContext({viewport:{width:f.width,height:900}}),p=await context.newPage();p.setDefaultTimeout(90000);p.on('pageerror',e=>errors.push(e.message));await p.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{const s=document.createElement('style');s.textContent='nextjs-portal{display:none!important}';document.head.append(s)}));await p.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());await json(p,'/api/auth/sign-in/email','POST',{email:a.email,password:a.password});await p.goto(url,{waitUntil:'domcontentloaded',timeout:120000});return p;};
 const gm=await account(f.gm),owner=await account(f.owner),other=await account(f.other),byUser=new Map([[f.gm.id,gm],[f.owner.id,owner],[f.other.id,other]]);
 const snap=()=>json(gm,base+'/snapshot'),execute=(uid,e)=>json(byUser.get(uid),base+'/commands','POST',e),button=(p,name)=>p.getByRole('button',{name}).filter({visible:true}).first();
 const watch=(p,predicate)=>p.waitForResponse(r=>r.url()===origin+base+'/commands'&&r.request().method()==='POST'&&predicate(r.request().postDataJSON()?.command?.action));
 const read=async(wait)=>{const response=await wait;assert.equal(response.status(),200,await response.text());return {wire:response.request().postDataJSON(),receipt:await response.json()};};
 const cast=async(uid,s,a)=>{const p=byUser.get(uid);await p.reload({waitUntil:'domcontentloaded'});const name=a.spellId==='antimagic-field'?f.amfName:a.spellId==='magic-vestment'?f.vestmentName:f.luminousName;
 await button(p,/^Magia/).click();await p.getByRole('searchbox',{name:'Buscar magia'}).fill(name);
 const wait=watch(p,x=>x?.spellId===a.spellId);
 if(a.spellId==='antimagic-field'){await button(p,new RegExp(name+'.*#2','i')).click();}
 else {await button(p,new RegExp(name,'i')).click();const sel=p.getByLabel('Espaço preparado da magia');if(await sel.count())await sel.selectOption(a.preparedEntryId);
 const targets=p.getByLabel(f.width===390?'Ações contextuais e alvos':'Alvos ao alcance');await targets.getByRole('button',{name:new RegExp("^Alvo: "+f.ownerName,"i")}).first().click();}
 const result=await read(wait);assert.equal(result.wire.command.action.preparedEntryId,a.preparedEntryId);return result;
 };
 const sheet=async(inside)=>{await owner.reload({waitUntil:'domcontentloaded'});await owner.getByTestId(f.width===390?'hero-line-effects-btn':'hero-card-effects-btn').first().click();const dialog=owner.getByRole('dialog',{name:'Minha ficha na campanha'});await dialog.waitFor();if(inside)await dialog.getByText('Campo Antimagia',{exact:false}).first().waitFor();else assert.equal(await dialog.getByText('Campo Antimagia',{exact:false}).count(),0);await shot(owner,'defensive-'+f.width+'-'+inside);await dialog.getByRole('button',{name:'Fechar',exact:true}).click();};
 const done=await scenario(f,snap,execute,cast,sheet);await gm.reload({waitUntil:'domcontentloaded'});assert.deepEqual((await snap()).encounter.combat,done.encounter.combat);await shot(gm,'defensive-settled-'+f.width);await Promise.all([gm.context().close(),owner.context().close(),other.context().close()]);
}assert.equal(errors.length,0,errors.join('\n'));}finally{await browser.close()}
