// Headless smoke for an existing password-protected room, against disposable loopback only.
// Run with Playwright Core available and CHROMIUM set. No real accounts/data.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { existingRoom } from "./lobby-fixture.mjs";
const require = createRequire(import.meta.url);
const origin = "http://127.0.0.1:3478";
assert.equal(process.env.BETTER_AUTH_URL, origin);
assert.equal(new URL(process.env.DATABASE_URL).href, "postgresql://lobbyqa@127.0.0.1:56472/lobbyqa");
const {chromium} = require("playwright-core");
const {generateCharacter} = require("../lib/game/generate-character.ts");
const browser = await chromium.launch({executablePath:process.env.CHROMIUM,headless:true,args:["--enable-unsafe-swiftshader"]});
const errors=[];
const button=(p,name)=>p.getByRole("button",{name,exact:true});
async function post(page,path,data,status=200){
  const r=await page.request.post(origin+path,{data,headers:{origin}});
  assert.equal(r.status(),status,path);
  return r.json();
}
async function player(name,width,seed) {
  const context=await browser.newContext({viewport:{width,height:900}});
  const page=await context.newPage();
  page.setDefaultTimeout(90_000);
  // Hide only Next.js local development indicator, which can cover lower HUD buttons.
  await page.addInitScript(() => document.addEventListener("DOMContentLoaded", () => {
    const style=document.createElement("style"); style.textContent="nextjs-portal{display:none!important}"; document.head.append(style);
  }));
  page.on("pageerror",e=>errors.push(e.message));
  await page.route("**/*",r=>r.request().url().startsWith(origin+"/")?r.continue():r.abort());
  const login=await post(page,"/api/auth/sign-up/email",{name,email:randomUUID()+"@example.invalid",password:randomUUID()});
  await post(page,"/api/characters",{...generateCharacter({classId:"fighter",raceId:"human",level:3,weaponId:"longsword",seed}),name:"Herói "+name,id:"pc_"+randomUUID()});
  return {page,context,id:login.user.id};
}
async function shot(page,name){
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name+" overflow");
  if(process.env.QA)await page.screenshot({path:process.env.QA+"/"+name+".png"});
}
try{
  const a=await player("Host QA",1280,10), b=await player("Guest QA",390,11);
  const password=randomUUID();
  // Existing room tests the mandatory join protection even when creation flag is OFF.
  const room=await existingRoom(a.id,"Sala protegida sintética",password);
  const roomUrl=origin+"/lobby/"+room.code;
  await a.page.goto(roomUrl,{waitUntil:"domcontentloaded",timeout:90_000});
  await a.page.getByText("Escolha seu personagem",{exact:true}).waitFor();
  await b.page.goto(roomUrl,{waitUntil:"domcontentloaded",timeout:90_000});
  await b.page.getByLabel("Senha da sala").fill("senha-incorreta");
  await button(b.page,"Entrar na sala").click();
  await b.page.getByText("Senha incorreta.",{exact:true}).waitFor();
  await shot(b.page,"lobby-protegido-mobile");
  assert.equal((await b.page.request.get(origin+"/api/lobby/"+room.id)).status(),404);
  await b.page.getByLabel("Senha da sala").fill(password);
  await button(b.page,"Entrar na sala").click();
  await b.page.getByText("Escolha seu personagem",{exact:true}).waitFor();
  await b.page.reload({waitUntil:"domcontentloaded",timeout:90_000});
  await b.page.getByText("Escolha seu personagem",{exact:true}).waitFor();
  await a.page.getByText("Guest QA",{exact:true}).first().waitFor();
  await shot(a.page,"lobby-protegido-desktop");
  await post(b.page,"/api/lobby/"+room.id+"/start",{},403);
  for(const p of [a.page,b.page]){
    await p.getByRole("button",{name:/Herói /}).first().click();
    await button(p,"Estou pronto").click();
  }
  await button(a.page,"Começar arena").click();
  await Promise.all([a.page,b.page].map(p=>p.waitForURL(/\/arena\/arena_/, {timeout:45_000})));
  assert.equal(a.page.url(),b.page.url());
  const arenaPath="/api"+new URL(a.page.url()).pathname;
  const state=await (await a.page.request.get(origin+arenaPath)).json();
  const actor=state.combat.combatants.find(c=>c.id===state.combat.initiative[state.combat.turnIndex].id);
  // Current actor is always a player at the start of two-player Arena fixtures.
  const current=actor.ownerId===a.id?a:b;
  const other=current===a?b:a;
  assert(actor.ownerId===current.id);
  const action={type:"end-turn",actorId:actor.id};
  await post(other.page,arenaPath+"/action",action,403);
  const after=await post(current.page,arenaPath+"/action",action);
  assert(after.version>state.version);
  await b.page.goto(roomUrl,{waitUntil:"domcontentloaded",timeout:90_000});
  await b.page.waitForURL(a.page.url());
  const resume=await (await b.page.request.get(origin+arenaPath)).json();
  assert.equal(resume.version,after.version);
  assert.deepEqual(resume.combat,after.combat);
  await shot(b.page,"arena-protegida-retomada");
  assert.deepEqual(errors,[]);
  console.log("Protected lobby via two independent browser contexts: wrong password denied, correct unlock, member reload, host-only start, actual turn + wrong actor denied, resume same combat version through lobby; 390/1280 no overflow.");
} finally { await browser.close(); }
process.exit(0);
