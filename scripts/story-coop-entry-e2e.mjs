// Story Solo/Coop tabs, compact list, private invite and online resume. Disposable DB only.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
const { chromium } = createRequire(import.meta.url)("playwright-core");
const origin = "http://127.0.0.1:3484";
assert.equal(process.env.BETTER_AUTH_URL, origin);
const db = new URL(process.env.DATABASE_URL);
assert.equal(db.host, "127.0.0.1:56477");
assert.equal(db.pathname, "/lobbyqa");
assert.equal(process.env.LOBBY_PASSWORDS_ENABLED, undefined);
const browsers = [],
  pages = [],
  errors = [];
// Production-local uses Secure cookies; Chromium treats loopback as trustworthy,
// but Playwright APIRequestContext may omit Secure cookies on HTTP loopback.
// Forward only the synthetic context's loopback cookies to this fixed origin.
async function qaHeaders(p, extra={}) {
  const cookies=(await p.context().cookies()).filter(c=>c.domain==="127.0.0.1");
  return {connection:"close",...(cookies.length?{cookie:cookies.map(c=>c.name+"="+c.value).join("; ")}:{}),...extra};
}
const post = async (p, path, data) =>
  p.request.post(origin + path, {
    data,
    headers: await qaHeaders(p,{origin}),
    maxRedirects: 0,
  });
const get = async (p, path) =>
  p.request.get(origin + path, {
    headers: await qaHeaders(p),
    maxRedirects: 0,
  });
async function check(response, status = 200) {
  const r = await response;
  assert.equal(
    r.status(),
    status,
    new URL(r.url()).pathname + " returned " + r.status(),
  );
  return r.json();
}
const button = (p, name) => p.getByRole("button", { name, exact: true });
const click = (p, name) => button(p, name).click();
async function person(name, width, authenticated = true) {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM,
    args: ["--enable-unsafe-swiftshader"],
  });
  browsers.push(browser);
  const p = await browser.newPage({
    viewport: { width, height: 900 },
    isMobile: width < 500,
    hasTouch: width < 500,
  });
  pages.push(p);
  p.setDefaultTimeout(90000);
  p.setDefaultNavigationTimeout(120000);
  await p.addInitScript(()=>document.addEventListener("DOMContentLoaded",()=>{const style=document.createElement("style");style.textContent="nextjs-portal{display:none!important}";document.head.append(style);}));
  p.on("pageerror", (e) => errors.push(e.name));
  p.on("response", (r) => {
    if (r.status() >= 400 && r.url().includes("/api/coop"))
      console.log("page", name, r.status(), r.request().method());
  });
  await p.route("**/*", (r) =>
    r
      .request()
      .url()
      .startsWith(origin + "/")
      ? r.continue()
      : r.abort(),
  );
  if (authenticated) await check(
    post(p, "/api/auth/sign-up/email", {
      name,
      email: randomUUID() + "@example.invalid",
      password: randomUUID(),
    }),
  );
  return p;
}
async function shot(p, label) {
  assert(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    label + " overflow",
  );
  if (process.env.QA)
    await p.screenshot({
      path: process.env.QA + "/" + label + ".png",
      fullPage: true,
      caret: "initial",
    });
}
const rev = (p, n) =>
  p
    .getByTestId("revision")
    .filter({ hasText: "rev. " + n })
    .waitFor();
const input = (data, command) => ({
  command,
  key: randomUUID(),
  sessionId: data.session?.id ?? null,
  expectedRevision: data.revision,
});
try {
  const a = await person("Alba", 1280, false),
    b = await person("Beto", 390);
  await a.goto(origin + "/campaign",{waitUntil:"domcontentloaded"});
  const require = createRequire(import.meta.url);
  const {
    createInitialCampaignSave,
    parseCampaignSave,
    beginPrologue,
  } = require("../lib/campaign/storage.ts");
  const { CAMPAIGN_STORAGE_KEY } = require("../lib/campaign/types.ts");
  const solo = JSON.stringify(beginPrologue(createInitialCampaignSave()));
  assert.equal(parseCampaignSave(solo).save.phase, "prologue");
  await a.evaluate(
    ([key, value]) => localStorage.setItem(key, value),
    [CAMPAIGN_STORAGE_KEY, solo],
  );
  await a.reload({waitUntil:"domcontentloaded"});
  await button(a, "Continuar Partida anterior").waitFor();
  const doomedKey = CAMPAIGN_STORAGE_KEY + ":slot:qa-delete:Aventura%20descart%C3%A1vel";
  const keepKey = CAMPAIGN_STORAGE_KEY + ":slot:qa-keep:Aventura%20preservada";
  await a.evaluate(([doomed,keep,raw])=>{
    localStorage.setItem(doomed,raw);localStorage.setItem(keep,raw);
    localStorage.setItem("qa-unrelated-character","unchanged");
  },[doomedKey,keepKey,solo]);
  await a.reload({waitUntil:"domcontentloaded"});
  await button(a,"Continuar Aventura descartável").waitFor();
  async function confirmDelete(label,accept){
    const dialogPromise=a.waitForEvent("dialog");
    const clicking=button(a,"Excluir partida "+label).click();
    const dialog=await dialogPromise;
    assert.equal(dialog.type(),"confirm");
    assert(dialog.message().includes(label));
    assert(dialog.message().includes("não pode ser desfeita"));
    if(accept)await dialog.accept();else await dialog.dismiss();
    await clicking;
  }
  await confirmDelete("Aventura descartável",false);
  assert.equal(await a.evaluate(key=>localStorage.getItem(key),doomedKey),solo);
  await confirmDelete("Aventura descartável",true);
  await button(a,"Continuar Aventura descartável").waitFor({state:"detached"});
  assert.equal(await a.evaluate(key=>localStorage.getItem(key),doomedKey),null);
  await a.reload({waitUntil:"domcontentloaded"});
  await button(a,"Continuar Aventura preservada").waitFor();
  assert.equal(await button(a,"Continuar Aventura descartável").count(),0);
  assert.equal(await a.evaluate(key=>localStorage.getItem(key),keepKey),solo);
  assert.equal(await a.evaluate(()=>localStorage.getItem("qa-unrelated-character")),"unchanged");
  console.log("PASS: compact local list, cancel, confirm delete, reload and other save isolation");
  await shot(a, "story-solo-1280");
  assert.equal(await a.getByRole("link",{name:/História Solo/}).getAttribute("aria-current"),"page");
  assert.equal(await a.getByRole("list",{name:"Lista de aventuras solo"}).locator("li").count(),2);
  await a.getByRole("link", { name: /História Cooperativa/ }).click();
  await a.waitForURL(u => u.pathname === "/entrar");
  const next = new URL(a.url()).searchParams.get("next");
  assert.equal(next, "/campaign?modo=coop");
  await check(post(a, "/api/auth/sign-up/email", {
    name: "Alba", email: randomUUID() + "@example.invalid", password: randomUUID()
  }));
  await a.goto(origin + next,{waitUntil:"domcontentloaded"});
  await a.getByRole("heading",{name:"Nenhuma aventura cooperativa ainda"}).waitFor();
  assert.equal(await a.getByRole("link",{name:/História Cooperativa/}).getAttribute("aria-current"),"page");
  assert.equal(await a.getByRole("heading",{name:"Minhas aventuras solo"}).count(),0);
  await shot(a,"story-coop-empty-1280");
  await a.getByRole("link",{name:/Nova aventura cooperativa/}).click();
  await a.getByLabel("Nome da aventura").waitFor();
  assert.equal(new URL(a.url()).searchParams.get("nova"),"1");
  // Keep the mobile Solo fixture independent from the desktop save.
  await b.goto(origin + "/campaign",{waitUntil:"domcontentloaded"});
  await b.evaluate(([key,raw])=>localStorage.setItem(key,raw),[CAMPAIGN_STORAGE_KEY,solo]);
  await b.reload({waitUntil:"domcontentloaded"});
  await button(b,"Continuar Partida anterior").waitFor();
  await shot(b, "story-solo-390");
  await b.getByRole("button",{name:/Nova aventura solo/}).click();
  await b.getByLabel("Nome da aventura").fill("Teste solo novo");
  await click(b,"Começar aventura");
  await button(b,"Voltar às partidas").waitFor();
  await click(b,"Voltar às partidas");
  await button(b,"Continuar Teste solo novo").waitFor();
  assert.equal(await b.getByRole("list",{name:"Lista de aventuras solo"}).locator("li").count(),2);
  assert.equal(await b.evaluate(key=>localStorage.getItem(key),CAMPAIGN_STORAGE_KEY),solo);
  await b.getByRole("link", { name: /História Cooperativa/ }).click();
  await b.getByRole("heading",{name:"Nenhuma aventura cooperativa ainda"}).waitFor();
  assert.equal(await b.getByRole("button",{name:/Continuar Teste solo novo/}).count(),0);
  await shot(b, "story-coop-empty-390");
  await b.getByRole("link",{name:/Nova aventura cooperativa/}).click();
  await b.getByLabel("Nome da aventura").waitFor();
  await shot(b,"story-create-390");
  await b.getByRole("link",{name:"← Minhas aventuras cooperativas"}).click();
  await b.getByRole("heading",{name:"Nenhuma aventura cooperativa ainda"}).waitFor();
  // Historical directory entry and create deep link remain compatible.
  await b.goto(origin+"/lobby/campanhas?criar=1",{waitUntil:"domcontentloaded"});
  await b.waitForURL(u=>u.pathname==="/campaign"&&u.searchParams.get("modo")==="coop"&&u.searchParams.get("nova")==="1");
  await b.getByLabel("Nome da aventura").waitFor();
  await b.getByRole("link",{name:"← Minhas aventuras cooperativas"}).click();
  await b.getByLabel("Link de convite").fill("https://invalid.example/lobby/campanhas/11111111-1111-4111-8111-111111111111");
  await click(b,"Entrar na aventura");
  await b.getByRole("alert").filter({hasText:"Cole o link de convite"}).waitFor();
  await a.getByLabel("Nome da aventura").fill("Os guardiões do vale");
  await a.getByLabel("Meu apelido").fill("Alba");
  await a.getByLabel("Nível inicial").fill("10");
  await a.locator("select[name=difficulty]").selectOption("explorer");
  await shot(a, "coop-directory");
  await click(a, "Criar aventura");
  await rev(a, 1);
  const url = a.url(),
    path = "/api/coop/" + url.split("/").pop();
  const load = (p = a) => check(get(p, path));
  await check(get(b, path), 404);
  await check(get(b, path + "/stream"), 404);
  await check(
    a.request.post(origin + path, {
      data: { type: "request", alias: "ab" },
      headers: await qaHeaders(a,{origin:"https://invalid.example"}),
    }),
    403,
  );
  await check(
    post(a, path, { ...input(await load(), { type: "open" }), snapshot: {} }),
    400,
  );
  await click(a, "Abrir sessão");
  await rev(a, 2);
  await a.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await click(a, "Copiar link de convite");
  const copied = await a.evaluate(() => navigator.clipboard.readText());
  assert.equal(copied, url);
  await b.getByLabel("Link de convite").fill(copied);
  await click(b,"Entrar na aventura");
  await b.waitForURL(copied);
  await b.getByLabel("Meu apelido").fill("Beto");
  await click(b, "Pedir entrada");
  await b.getByText(/Pedido enviado/).waitFor();
  assert.deepEqual(await check(get(b, "/api/coop")), []);
  await check(get(b, path + "/stream"), 404);
  await click(a, "Aprovar Beto");
  await click(b, "Aceitar convite");
  await button(b, "Entrar na sessão").waitFor();
  await check(get(b, path), 404);
  await check(get(b, path + "/stream"), 404);
  await click(b, "Entrar na sessão");
  await rev(b, 5);
  await rev(a, 5);
  await check(post(b, path, input(await load(), { type: "close" })), 404);
  await a.getByRole("checkbox", { name: /Beto/ }).check();
  await click(a, "Confirmar formação");
  await rev(b, 6);
  await rev(a, 6);
  assert.equal((await load()).party.length, 2);
  await shot(a, "coop-table");
  await shot(b, "coop-mobile");
  console.log(
    "PASS: distinct tabs, auth next, legacy redirect, create forms, reject external invite, paste real link, approval, two players, same private session",
  );
  await a.goto(origin + "/campaign",{waitUntil:"domcontentloaded"});
  await button(a, "Continuar Partida anterior").waitFor();
  assert.equal(await a.evaluate(key=>localStorage.getItem(key), CAMPAIGN_STORAGE_KEY), solo);
  await confirmDelete("Aventura preservada",true);
  await button(a,"Continuar Aventura preservada").waitFor({state:"detached"});
  assert.equal(await a.evaluate(key=>localStorage.getItem(key),keepKey),null);
  assert.equal(await a.evaluate(key=>localStorage.getItem(key),CAMPAIGN_STORAGE_KEY),solo);
  assert.equal((await load()).revision,6);
  await a.getByRole("link",{name:/História Cooperativa/}).click();
  await a.getByRole("list",{name:"Lista de aventuras cooperativas"}).waitFor();
  assert.equal(await a.getByRole("heading",{name:"Minhas aventuras solo"}).count(),0);
  await shot(a,"story-coop-saved-1280");
  await a.getByRole("link",{name:/Os guardiões do vale/}).click();
  await rev(a, 6);
  await b.getByRole("link",{name:"← Minhas aventuras cooperativas"}).click();
  await b.getByRole("list",{name:"Lista de aventuras cooperativas"}).waitFor();
  await shot(b,"story-coop-saved-390");
  await b.getByRole("link",{name:/História Solo/}).click();
  await button(b,"Continuar Teste solo novo").waitFor();
  assert.deepEqual(errors,[]);
  console.log("PASS: solo legacy bytes unchanged, co-op reopening from Story, no browser errors");
} catch (error) {
  if (process.env.QA) for (const [i,p] of pages.entries()) await p.screenshot({path:process.env.QA + "/failure-"+i+".png"}).catch(()=>{});
  console.error(error);
  process.exitCode=1;
} finally {
  // Close SSE pages first and bound teardown; report cleanup failures separately.
  let timeout;
  const closed = await Promise.race([
    (async () => { await Promise.allSettled(pages.map(p=>p.close())); await Promise.allSettled(browsers.map(b=>b.close())); return true; })(),
    new Promise(resolve => { timeout=setTimeout(()=>resolve(false),15000); }),
  ]);
  clearTimeout(timeout);
  if (!closed) { console.error("QA teardown timeout (assertions finished)"); process.exitCode ||= 2; }
}
process.exit(process.exitCode ?? 0);
