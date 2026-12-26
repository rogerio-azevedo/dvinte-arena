// QA against local synthetic server only. No mutation of real accounts or character sheets.
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {createRequire} from "node:module";
import {setTimeout as sleep} from "node:timers/promises";
const require = createRequire(import.meta.url);
const {chromium}=require("playwright-core");
const origin="http://127.0.0.1:3486";
assert.equal(process.env.BETTER_AUTH_URL,origin);
assert.equal(process.env.DATABASE_URL,"postgresql://postgres@127.0.0.1:56481/dvinte_rolls_qa");
const browser=await chromium.launch({executablePath:process.env.CHROMIUM,headless:true,args:["--enable-unsafe-swiftshader","--disable-background-timer-throttling"]});
const key="dvinte.localArena.activeRun.v1";
const errors=[];
async function until(fn,label,timeout=60000){const end=Date.now()+timeout; while(Date.now()<end){const x=await fn();if(x)return x;await sleep(100);}throw Error("Timeout "+label);}
try {
 for(const width of (process.env.QA_WIDTH ? [Number(process.env.QA_WIDTH)] : [1280,390])) {
   const context=await browser.newContext({viewport:{width,height:844}});
   const page=await context.newPage();page.setDefaultTimeout(120000);page.on("pageerror",e=>errors.push(e.message));
   await page.addInitScript(()=>document.addEventListener("DOMContentLoaded",()=>{const s=document.createElement("style");s.textContent="nextjs-portal{display:none!important}";document.head.append(s);}));
   await page.route("**/*",r=>r.request().url().startsWith(origin+"/")?r.continue():r.abort());
   const sign=await context.request.post(origin+"/api/auth/sign-up/email",{headers:{origin},data:{name:"QA rolagens",email:randomUUID()+"@example.invalid",password:randomUUID()}});
   assert.equal(sign.status(),200,await sign.text());
   const loaded = page.waitForResponse(r=>r.url()===origin+"/api/characters" && r.ok(),{timeout:120000});
   await page.goto(origin+"/arena/local",{waitUntil:"domcontentloaded"});
   await loaded;
   console.log(width,"entry");
   try {
   await page.getByRole("button",{name:"Abrir Treino Tático"}).click();
   console.log(width,"treino");
   await page.getByLabel(/Usar grupo de demonstração/).check();
   console.log(width,"demo");
   await page.getByRole("button",{name:/Matilha de Lobos/}).click();
   console.log(width,"scenario");
   const dlg=page.getByRole("dialog",{name:"Rolagem de iniciativa"});
   await dlg.waitFor();
   const read=()=>page.evaluate(k=>JSON.parse(sessionStorage.getItem(k)||"null")?.combat,key);
   const first=await until(async()=>{const s=await read();return s?.interactiveRolls?.phase==="initiative"?s:null},"pending initiative");
   assert.equal(first.interactiveRolls.pending.length,2);
   assert(first.interactiveRolls.pending.every(r=>!r.result));
   assert.equal(first.interactiveRolls.pending[0].deadlineAtMs-first.interactiveRolls.pending[0].availableAtMs,10000);
   if(process.env.QA)await page.screenshot({path:process.env.QA+"/initiative-"+width+".png",timeout:3000}).catch(()=>{});
   if(width===1280) {
      await dlg.getByRole("button",{name:/Rolar todos os meus/}).click();
      const resolved=await until(async()=>{const s=await read();return s?.interactiveRolls?.phase==="combat"?s:null},"manual batch");
      assert(resolved.interactiveRolls.recentResolved.filter(r=>r.kind==="initiative").every(r=>r.resolutionSource==="manual"));
      assert.notEqual(first.rngState,resolved.rngState);
      console.log("1280: iniciativa clicada, dois dados canônicos, RNG avança apenas após pedido.");
   } else {
      const start=first.interactiveRolls.pending[0].createdAtMs,deadline=first.interactiveRolls.pending[0].deadlineAtMs;
      await page.reload({waitUntil:"domcontentloaded"});
      const resolved=await until(async()=>{const s=await read();return s?.interactiveRolls?.phase==="combat"?s:null},"fallback after reload");
      const init=resolved.interactiveRolls.recentResolved.filter(r=>r.kind==="initiative");
      assert.equal(init.length,2);
      assert(init.every(r=>r.resolutionSource==="timeout" && r.resolvedAtMs>=deadline &&
        r.result.fallbackLabelPt==="Rolado automaticamente após 10s" && r.createdAtMs===start));
      assert(Date.now()-start>=10000);
      console.log("390: reload durante iniciativa, timeout real 10s; prazo original e fallback explícito preservados.");
   }
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   if(process.env.QA)await page.screenshot({path:process.env.QA+"/combat-"+width+".png",timeout:4000}).catch(()=>{});
   } catch(e) {
     if(process.env.QA)await page.screenshot({path:process.env.QA+"/failure-"+width+".png",timeout:4000}).catch(()=>{});
     console.log((await page.locator("body").innerText()).slice(0,2400)); throw e;
   } finally { await context.close(); }
 }
 assert.deepEqual(errors,[]);
 console.log("PASS Browser Arena Local "+(process.env.QA_WIDTH ?? "1280/390")+".");
} finally {await browser.close();}
