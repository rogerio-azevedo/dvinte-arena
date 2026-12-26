// Disposable local deployment only. Two separate Chromium processes.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
const { chromium } = createRequire(import.meta.url)("playwright-core");
const origin = "http://127.0.0.1:3478";
assert.equal(process.env.BETTER_AUTH_URL, origin);
const db = new URL(process.env.DATABASE_URL);
assert.equal(db.host, "127.0.0.1:56472");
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
async function person(name, width) {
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
  p.setDefaultTimeout(30000);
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
  await check(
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
  const a = await person("Alba", 1360),
    b = await person("Beto", 390);
  await a.goto(origin + "/lobby");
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
  await a.getByLabel("Nome da sala").waitFor();
  assert.equal(await a.getByLabel("Exigir senha").count(), 0);
  await a
    .getByRole("link", { name: /Campanha cooperativa/ })
    .first()
    .click();
  await a.getByRole("link", { name: /Nova aventura cooperativa/ }).click();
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
  await check(
    post(a, "/api/lobby", { name: "A", password: randomUUID() }),
    503,
  );
  await check(post(a, "/api/lobby", {}));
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
  await b.goto(url);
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
    "Directory, disabled password creation, origin, approval, session ACL, mobile and desktop OK",
  );
  for (const n of [7, 8]) {
    await click(a, "Avançar");
    await rev(a, n);
    await rev(b, n);
  }
  await click(a, "Iniciar combate");
  const turn = (p, n) =>
    p
      .getByTestId("turn")
      .filter({ hasText: "rev. " + n })
      .first()
      .waitFor({ state: "attached", timeout: 60000 });
  await Promise.all([turn(a, 9), turn(b, 9)]);
  const state = await load();
  const combat = state.progress.activeCombat;
  assert(state.progress.checkpoint.plan.adaptive);
  const actor = combat.combatants.find(
    (u) =>
      u.id ===
      (combat.pendingAoo?.reactorId ?? combat.initiative[combat.turnIndex].id),
  );
  const current = actor.ownerId === state.you ? a : b;
  const action = {
    actorId: actor.id,
    type: combat.pendingAoo ? "decline-aoo" : "end-turn",
  };
  await check(
    post(current === a ? b : a, path, input(state, { type: "act", action })),
    404,
  );
  await check(
    post(a, path, input(state, { type: "roster", userIds: [state.you] })),
    409,
  );
  await check(
    post(a, path, input(state, { type: "pass" })),
    current === a ? 404 : 409,
  );
  const end = current
    .getByRole("button", { name: /^Encerrar( turno)?$/ })
    .filter({ visible: true })
    .first();
  await end.waitFor({ timeout: 60000 });
  await shot(a, "coop-arena");
  await shot(b, "coop-arena-mobile");
  await end.click();
  await Promise.all([turn(a, 10), turn(b, 10)]);
  const saved = await load();
  assert.equal(saved.revision, 10);
  assert.deepEqual(
    (await load(b)).progress.activeCombat,
    saved.progress.activeCombat,
  );
  console.log(
    "Real Arena turn authorized, stale roster and unauthorized action rejected, both browsers synchronized",
  );
  await b.reload();
  await turn(b, 10);
  const close = input(saved, { type: "close" });
  const [x, y] = await Promise.all([
    check(post(a, path, close)),
    check(post(a, path, close)),
  ]);
  assert.deepEqual(x, y);
  assert.equal(x.revision, 11);
  await check(post(a, path, { ...close, key: randomUUID() }), 409);
  await rev(b, 11);
  await rev(a, 11);
  await click(a, "Abrir sessão");
  await turn(a, 12);
  await button(b, "Entrar na sessão").waitFor();
  await check(get(b, path + "/stream"), 404);
  await click(b, "Entrar na sessão");
  await Promise.all([turn(a, 13), turn(b, 13)]);
  const resumed = await load(b);
  assert.notEqual(resumed.session.id, saved.session.id);
  assert.deepEqual(resumed.progress.activeCombat, saved.progress.activeCombat);
  assert.deepEqual(resumed.party, saved.party);
  const revoked = await b.evaluate(async (path) => {
    const abort = AbortSignal.timeout(9500);
    const res = await fetch(path + "/stream", { signal: abort });
    if (!res.ok) return false;
    const reader = res.body.getReader();
    const first = await reader.read();
    if (!new TextDecoder().decode(first.value).includes("data: 13"))
      return false;
    const logout = await fetch("/api/auth/sign-out", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    if (!logout.ok) return false;
    return (await reader.read()).done;
  }, path);
  assert(revoked);
  await check(get(b, path), 401);
  await check(get(b, path + "/stream"), 401);
  assert.equal(
    await a.evaluate((key) => localStorage.getItem(key), CAMPAIGN_STORAGE_KEY),
    solo,
  );
  assert.deepEqual(errors, []);
  console.log(
    "Logout revoked open SSE and HTTP. Existing solo save unchanged.",
  );
  console.log(
    "Identical retry and conflict, reload, close, reopen, SSE rejoin with same combat OK",
  );
} catch (e) {
  for (const p of pages)
    if (!p.isClosed())
      console.error((await p.locator("body").innerText()).slice(0, 420));
  console.error(
    e.name,
    e.stack
      ?.split("\n")
      .filter(
        (line) =>
          line.trim().startsWith("at ") && line.includes("coop-e2e.mjs"),
      ),
  );
  process.exitCode = 1;
} finally {
  await Promise.all(browsers.map((b) => b.close()));
}
