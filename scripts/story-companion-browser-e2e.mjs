// Independent browser acceptance harness, only local synthetic DB.
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { setTimeout as wait } from "node:timers/promises";
const root=process.env.QA_WORKTREE ?? process.cwd();
const require=createRequire(root+"/package.json");
const {chromium}=require("playwright-core");
const {generateCharacter}=require(root+"/lib/game/generate-character.ts");
const {currentActor,getLegalActions}=require(root+"/lib/rules/combat/engine.ts");
const {chooseMonsterAction}=require(root+"/lib/ai/tactics.ts");
const {CAMPAIGN_STORAGE_KEY}=require(root+"/lib/campaign/types.ts");
const {db}=require(root+"/lib/db/client.ts");
const schema=require(root+"/lib/db/schema/index.ts");
const {eq}=require("drizzle-orm");
const origin="http://127.0.0.1:3485";
assert.equal(process.env.BETTER_AUTH_URL,origin);
assert.equal(new URL(process.env.DATABASE_URL).href,"postgresql://lobbyqa@127.0.0.1:56478/lobbyqa");
const browser=await chromium.launch({executablePath:process.env.CHROMIUM,headless:true,args:["--enable-unsafe-swiftshader","--disable-renderer-backgrounding","--disable-background-timer-throttling"]});
const errors=[];
const pages=[];
async function api(person,path,method="GET",data,status=200){
 const cookies=(await person.context.cookies()).filter(c=>c.domain==="127.0.0.1");
 const r=await person.context.request.fetch(origin+path,{method,headers:{origin,...(cookies.length?{cookie:cookies.map(c=>c.name+"="+c.value).join("; ")}:{})},...(data?{data}:{}),timeout:45000});
 assert.equal(r.status(),status,path+" "+(await r.text()).slice(0,180));return r.json();
}
async function person(name,width){
 const context=await browser.newContext({viewport:{width,height:900}});
 const page=await context.newPage();pages.push(page);page.setDefaultTimeout(90000);page.setDefaultNavigationTimeout(120000);
 page.on("pageerror",e=>errors.push(e.message));
 await page.addInitScript(()=>document.addEventListener("DOMContentLoaded",()=>{const s=document.createElement("style");s.textContent="nextjs-portal{display:none!important}";document.head.append(s);}));
 await page.route("**/*",r=>r.request().url().startsWith(origin+"/")?r.continue():r.abort());
 const person={context,page,id:null,dinoAssets:0};
 page.on("response",r=>{if(r.url().includes("/fleshraker-dino.glb")&&r.status()===200)person.dinoAssets++;});
 const response=await api(person,"/api/auth/sign-up/email","POST",{name,email:randomUUID()+"@example.invalid",password:randomUUID()});
 person.id=response.user.id;return person;
}
async function shot(person,label){
 const p=person.page;
 await p.locator("canvas").first().waitFor({timeout:90000});
 await until(()=>person.dinoAssets>0,"render asset "+label);
 await wait(2000);
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),label+" overflow");
 if(process.env.QA)await p.screenshot({path:process.env.QA+"/"+label+".png",caret:"initial"});
}
const button=(p, name)=>p.page.getByRole("button",{name,exact:typeof name==="string"}).first();
async function click(p,name){await p.page.bringToFront();await button(p,name).click();}
async function until(fn,label,timeout=90000){const deadline=Date.now()+timeout;while(Date.now()<deadline){const result=await fn();if(result)return result;await wait(250);}throw Error("Timeout "+label);}
async function soloRead(p){
 return p.page.evaluate(key=>{
   for(const k of Object.keys(localStorage).filter(k=>k.startsWith(key+":slot:"))){
     const raw=localStorage.getItem(k);try {const save=JSON.parse(raw);if(save?.party?.some(h=>h.name==="Druida Review QA"))return save;}catch{/* not save */}
   }return null;
 },CAMPAIGN_STORAGE_KEY);
}
async function officialHash(id){
 const chars=await db.select().from(schema.character).where(eq(schema.character.id,id));
 const comps=await db.select().from(schema.heroCompanion).where(eq(schema.heroCompanion.ownerEntityId,id));
 const progress=await db.select().from(schema.characterProgress).where(eq(schema.characterProgress.characterId,id));
 assert.equal(chars.length,1);assert.equal(comps.length,1);
 return createHash("sha256").update(JSON.stringify({chars,comps,progress})).digest("hex");
}
function companionFacts(combat,owner){
 const companions=combat.combatants.filter(c=>c.companionMeta);
 assert.equal(companions.length,1);
 const dino=companions[0];assert.equal(dino.team,"party");assert.equal(dino.name,"Dino Review QA");
 assert.equal(dino.companionMeta.ownerCombatantId,owner.id);
 assert.equal(dino.companionMeta.speciesId,"fleshraker");assert.equal(dino.ownerId,owner.ownerId??dino.ownerId);
 assert(dino.attacks.length>0);assert(combat.initiative.some(i=>i.id===dino.id));assert.notEqual(dino.id,owner.id);
 return dino;
}
try {
 const a=await person("Druida QA",1280), b=await person("Convidado QA",390);
 const build={...generateCharacter({classId:"druid",raceId:"human",level:8,seed:314}),id:"pc_"+randomUUID(),ownerId:a.id,name:"Druida Review QA"};
 await api(a,"/api/characters","POST",build);
 await api(a,"/api/companions","POST",{ownerContext:"character",ownerEntityId:build.id,name:"Dino Review QA",speciesId:"fleshraker",notes:"CONFIDENCIAL_REVIEW_TEST"},201);
 await api(b,"/api/companions?ownerContext=character&ownerEntityId="+build.id,"GET",undefined,403);
 const original=await officialHash(build.id);
 // Solo UI: select the actual account hero and launch chapter 1.
 await a.page.goto(origin+"/campaign",{waitUntil:"domcontentloaded"});
 await click(a,/Nova aventura solo/);await a.page.getByLabel("Nome da aventura").fill("Solo QA Dino");
 await click(a,"Começar aventura");
 await button(a,"Usar só meus personagens").waitFor();
 await click(a,"Usar só meus personagens");
 await click(a,/Iniciar Campanha/);await click(a,"Pular prólogo");await click(a,"Pular introdução");
 let save=await until(async()=>{const s=await soloRead(a);return s?.activeCombat?s:null;},"Solo combat");
 const dino=companionFacts(save.activeCombat,save.party[0]);
 assert.equal(save.party.length,1);
 await shot(a,"story-solo-companion-desktop");
 await a.page.reload({waitUntil:"domcontentloaded"});
 await click(a,"Continuar Solo QA Dino");
 save=await until(async()=>{const s=await soloRead(a);return s?.activeCombat?s:null;},"Solo reload");
 assert.equal(companionFacts(save.activeCombat,save.party[0]).id,dino.id);
 // End real owner/companion turns from UI; no combat state is directly mutated.
 let soloTurn=false,soloAttack=false;
 for(let i=0;i<24&&save.activeCombat.status==="active";i++){
   const state=save.activeCombat;
   if(state.pendingAoo){const decline=button(a,/Recusar|Ignorar/);if(await decline.isVisible())await decline.click();else break;}
   else if(currentActor(state).team==="party"){
     const wasDino=currentActor(state).id===dino.id;
     if(wasDino){
       const targetButtons=a.page.getByRole("button",{name:/^Atacar: /});
       if(await targetButtons.count() && await targetButtons.first().isEnabled()){
         await targetButtons.first().click();soloAttack=true;
       }else{
         await button(a,/^Encerrar( turno)?$/).waitFor();await click(a,/^Encerrar( turno)?$/);
       }
       soloTurn=true;
     } else {await button(a,/^Encerrar( turno)?$/).waitFor();await click(a,/^Encerrar( turno)?$/);}

   }
   const oldSeq=state.eventSeq??state.round+":"+state.turnIndex+":"+state.log.length;
   save=await until(async()=>{const s=await soloRead(a);const c=s?.activeCombat;return c&&(c.eventSeq??c.round+":"+c.turnIndex+":"+c.log.length)!==oldSeq?s:null;},"Solo action advance");
   if(soloTurn&&soloAttack) break;
 }
 assert(soloTurn,"Solo UI never controlled Dino's initiative");
 assert.equal(await officialHash(build.id),original);
 console.log("PASS Solo: independent companion initiative, own turn, reload identity, official data unchanged; attack UI:",soloAttack);
 // Coop UI: host chooses account hero, invitee receives generated hero.
 await a.page.goto(origin+"/campaign?modo=coop&nova=1",{waitUntil:"domcontentloaded"});
 await a.page.getByText("Druida Review QA",{exact:false}).first().waitFor();
 await a.page.getByLabel("Nome da aventura").fill("Coop QA Dino");
 await a.page.getByLabel("Meu apelido").fill("Alba");
 await click(a,"Criar aventura");
 const rev=(p,n)=>p.page.getByTestId("revision").filter({hasText:"rev. "+n}).waitFor();
 await rev(a,1);const room=a.page.url(),path="/api/coop/"+room.split("/").pop();
 const load=(p=a)=>api(p,path);
 const cmd=(p,state,command,status=200)=>api(p,path,"POST",{command,key:randomUUID(),sessionId:state.session?.id??null,expectedRevision:state.revision},status);
 await click(a,"Abrir sessão");await rev(a,2);
 await b.page.goto(room,{waitUntil:"domcontentloaded"});await b.page.getByLabel("Meu apelido").fill("Beto");
 await click(b,"Pedir entrada");await button(a,"Aprovar Beto").waitFor();
 await click(a,"Aprovar Beto");await click(b,"Aceitar convite");await click(b,"Entrar na sessão");
 await rev(a,5);await rev(b,5);await a.page.getByRole("checkbox",{name:/Beto/}).check();await click(a,"Confirmar formação");
 await rev(a,6);await rev(b,6);
 for(const n of [7,8]){await click(a,"Avançar");await rev(a,n);await rev(b,n);}
 await click(a,"Iniciar combate");
 let state=await until(async()=>{const s=await load();return s.progress.activeCombat?s:null;},"Coop combat");
 const hero=state.party.find(h=>h.ownerId===a.id), c=companionFacts(state.progress.activeCombat,hero);
 assert.equal(state.party.length,2);assert.equal(c.ownerId,a.id);
 assert(!JSON.stringify(state).includes("CONFIDENCIAL_REVIEW_TEST"));
 await shot(a,"story-coop-companion-desktop");await shot(b,"story-coop-companion-mobile");
 // Drive legal actions under the real owning account and observe natural attacks; no terminal state injection.
 let attacked=false,checkedAcl=false,acted=0;
 for(;acted<200;acted++){
   state=await load();const combat=state.progress.activeCombat;if(combat.status!=="active")break;
   const actor=combat.pendingAoo?combat.combatants.find(c=>c.id===combat.pendingAoo.reactorId):currentActor(combat);
   const owner=actor.ownerId===a.id?a:b;
   if(actor.id===c.id&&!checkedAcl){
     await cmd(b,state,{type:"act",action:{type:combat.pendingAoo?"decline-aoo":"end-turn",actorId:actor.id}},404);
     checkedAcl=true;
   }
   let action;
   if(combat.pendingAoo) action={type:"decline-aoo",actorId:actor.id};
   else if(actor.id===c.id){
     action=getLegalActions(combat,actor.id).find(act=>act.type==="attack"||act.type==="full-attack")??chooseMonsterAction(combat);
   } else action={type:"end-turn",actorId:actor.id};
   if(actor.id===c.id&&["attack","full-attack"].includes(action.type)){
     const target=owner.page.getByRole("button",{name:/^Atacar: /}).first();
     if(action.type==="attack"&&await target.count()&&await target.isEnabled()){
       await owner.page.bringToFront();await target.click();
       await until(async()=>{const current=await load();return current.revision>state.revision?current:null;},"Coop attack by UI");
       console.log("Dino actual attack UI");
     }else await cmd(owner,state,{type:"act",action});
     attacked=true;break;
   }
   await cmd(owner,state,{type:"act",action});
 }
 assert(checkedAcl&&attacked,"Dino did not perform legal attack under owner / ACL");
 state=await load();
 const oldId=companionFacts(state.progress.activeCombat,hero).id;
 await a.page.reload({waitUntil:"domcontentloaded"});await b.page.reload({waitUntil:"domcontentloaded"});
 const restored=await load();
 assert.equal(companionFacts(restored.progress.activeCombat,hero).id,oldId);
 assert.equal(await officialHash(build.id),original);
 assert.deepEqual(errors,[]);
 console.log("PASS Coop: independent companion attack, real account ACL, reload, source hashes unchanged, party remains 2; action count",acted+1);
} catch(error){
 console.error(error);
 if(process.env.QA)for(const[i,p]of pages.entries())if(!p.isClosed())await p.screenshot({path:process.env.QA+"/failure-"+i+".png"}).catch(()=>{});
 process.exitCode=1;
} finally { await browser.close(); }
process.exit(process.exitCode??0);
