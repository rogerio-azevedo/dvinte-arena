// Modo História entry → same private co-op directory, host and invitee browsers. Disposable DB only.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
const { chromium } = createRequire(import.meta.url)("playwright-core");
const origin = "http://127.0.0.1:3483";
assert.equal(process.env.BETTER_AUTH_URL, origin);
const db = new URL(process.env.DATABASE_URL);
assert.equal(db.host, "127.0.0.1:56476");
assert.equal(db.pathname, "/lobbyqa");
assert.equal(process.env.LOBBY_PASSWORDS_ENABLED, undefined);
const browsers = [],
  pages = [],
  errors = [];
const post = (p, path, data) =>
  p.request.post(origin + path, {
    data,
    headers: { origin, connection: "close" },
    maxRedirects: 0,
  });
const get = (p, path) =>
  p.request.get(origin + path, {
    headers: { connection: "close" },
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
  console.log("PASS: local cancel, confirm delete, reload and other save isolation alongside co-op CTAs");
  await shot(a, "story-entry-1280");
  await a.getByRole("link", { name: "Começar aventura cooperativa" }).click();
  await a.waitForURL(u => u.pathname === "/entrar");
  const next = new URL(a.url()).searchParams.get("next");
  assert.equal(next, "/lobby/campanhas?criar=1");
  await check(post(a, "/api/auth/sign-up/email", {
    name: "Alba", email: randomUUID() + "@example.invalid", password: randomUUID()
  }));
  await a.goto(origin + next,{waitUntil:"domcontentloaded"});
  await a.getByLabel("Nome da campanha").waitFor();
  assert.equal(await a.locator("h2").first().innerText(), "Nova campanha");
  await b.goto(origin + "/campaign",{waitUntil:"domcontentloaded"});
  await shot(b, "story-entry-390");
  await b.getByRole("link", { name: "Começar aventura cooperativa" }).click();
  await b.getByLabel("Nome da campanha").waitFor();
  assert.equal(await b.locator("h2").first().innerText(), "Nova campanha");
  await shot(b, "story-create-390");
  await b.getByRole("link", { name: "← Modo História" }).click();
  await b.getByRole("link", { name: /Minhas campanhas e convites/ }).click();
  await b.getByRole("heading", { name: "Minhas campanhas" }).waitFor();
  assert.equal(await b.locator("h2").first().innerText(), "Minhas campanhas");
  await b.getByText(/Suas aventuras e convites aprovados/).waitFor();
  await shot(b, "story-directory-390");
  await a.getByLabel("Nome da campanha").fill("Os guardiões do vale");
  await a.getByLabel("Meu apelido").fill("Alba");
  await a.getByLabel("Nível inicial").fill("10");
  await a.locator("select[name=difficulty]").selectOption("explorer");
  await shot(a, "coop-directory");
  await click(a, "Criar campanha");
  await rev(a, 1);
  const url = a.url(),
    path = "/api/coop/" + url.split("/").pop();
  const load = (p = a) => check(get(p, path));
  await check(get(b, path), 404);
  await check(get(b, path + "/stream"), 404);
  await check(
    a.request.post(origin + path, {
      data: { type: "request", alias: "ab" },
      headers: { origin: "https://invalid.example" },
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
  await b.goto(copied,{waitUntil:"domcontentloaded"});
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
    "PASS: Story entry, auth next, create form priority on 1280/390, invite link, approval, two players, same private co-op session",
  );
  await a.goto(origin + "/campaign",{waitUntil:"domcontentloaded"});
  await button(a, "Continuar Partida anterior").waitFor();
  assert.equal(await a.evaluate(key=>localStorage.getItem(key), CAMPAIGN_STORAGE_KEY), solo);
  await confirmDelete("Aventura preservada",true);
  await button(a,"Continuar Aventura preservada").waitFor({state:"detached"});
  assert.equal(await a.evaluate(key=>localStorage.getItem(key),keepKey),null);
  assert.equal(await a.evaluate(key=>localStorage.getItem(key),CAMPAIGN_STORAGE_KEY),solo);
  assert.equal((await load()).revision,6);
  await a.getByRole("link",{name:/Minhas campanhas e convites/}).click();
  await a.getByRole("link",{name:/Os guardiões do vale/}).click();
  await rev(a, 6);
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
