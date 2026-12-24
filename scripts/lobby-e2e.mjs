import { existingRoom } from "./lobby-fixture.mjs";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");
const { generateCharacter } = require("../lib/game/generate-character.ts");

const origin = "http://127.0.0.1:3478";
assert.equal(process.env.BETTER_AUTH_URL, origin);
assert.equal(new URL(process.env.DATABASE_URL).pathname, "/lobbyqa");
assert.equal(new URL(process.env.DATABASE_URL).hostname, "127.0.0.1");
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM,
  args: ["--enable-unsafe-swiftshader"],
});
const pages = [];
const button = (p, name) => p.getByRole("button", { name, exact: true });
const text = (p, t) => p.getByText(t, { exact: true }).first().waitFor();
const post = (p, path, data, base = origin) =>
  p.request.post(base + path, {
    headers: { origin: base, connection: "close" },
    data,
    maxRedirects: 0,
  });
const api = async (res, status = 200) => {
  const r = await res;
  assert.equal(r.status(), status, r.url() + " " + r.status());
  return r.json();
};
async function player(name, width, seed) {
  const ctx = await browser.newContext({
    viewport: { width, height: 900 },
    isMobile: width === 390,
    hasTouch: width === 390,
  });
  const page = await ctx.newPage();
  pages.push(page);
  page.setDefaultTimeout(12000);
  page.on("pageerror", (err) => console.error("Browser error", err.name));
  await page.route("**/*", (route) =>
    route
      .request()
      .url()
      .startsWith(origin + "/")
      ? route.continue()
      : route.abort(),
  );
  await api(
    post(page, "/api/auth/sign-up/email", {
      name,
      email: randomUUID() + "@example.invalid",
      password: randomUUID(),
    }),
  );
  const hero = {
    ...generateCharacter({ level: 1, classId: "fighter", seed }),
    name: "Herói " + name,
    id: "pc_" + randomUUID(),
  };
  await api(post(page, "/api/characters", hero));
  return page;
}
async function layout(p, label) {
  assert(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    label + " horizontal overflow",
  );
  if (process.env.QA)
    await p.screenshot({ path: process.env.QA + "/" + label + ".png" });
}
async function create(p, name) {
  await p.goto(origin + "/lobby");
  await p.locator("article").first().waitFor();
  await p.getByLabel("Nome da sala").fill(name);
  assert.equal(await p.getByLabel("Exigir senha").count(), 0);
  const resp = p.waitForResponse(
    (r) => r.url() === origin + "/api/lobby" && r.request().method() === "POST",
  );
  await button(p, "Criar sala").click();
  const room = await api(resp);
  assert.equal(room.protected, false);
  await text(p, "Escolha seu personagem");
  return room;
}
async function run() {
  const guest = await browser.newPage();
  for (const path of ["", "/x", "/x/stream", "/code/OLD1"])
    await api(guest.request.get(origin + "/api/lobby" + path), 401);
  await guest.goto(origin + "/lobby/OLD1");
  assert.equal(new URL(guest.url()).pathname, "/entrar");
  await guest.close();
  const a = await player("Atlas", 1366, 1),
    b = await player("Brisa", 390, 2);
  console.log("Auth and heroes OK");
  const get = (p, path) =>
    p.request.get(origin + "/api/lobby" + path, { timeout: 5000 });
  await api(
    a.request.post(origin + "/api/lobby", {
      headers: { origin: "https://example.invalid" },
    }),
    403,
  );
  await api(post(a, "/api/lobby", { mode: "coop" }), 400);
  await api(post(a, "/api/lobby", { password: "too" }), 503);
  await api(post(a, "/api/lobby", { name: "x".repeat(2049) }), 413);
  const old = await api(get(b, "/code/OLD1"));
  assert.equal(old.name, "Sala OLD1");
  assert.equal(old.protected, false);
  assert(!old.id);
  await b.goto(origin + "/lobby/OLD1");
  await text(b, "Escolha seu personagem");
  await b
    .locator("main")
    .getByRole("button", { name: "Sair", exact: true })
    .click();
  await b.waitForURL(origin + "/lobby");
  const publicRoom = await create(a, "Aventureiros");
  const { id, code } = publicRoom;
  for (const path of ["/" + id, "/" + id + "/stream"])
    await api(get(b, path), 404);
  await api(post(b, "/api/lobby/" + id + "/ready", {}), 404);
  for (let i = 0; i < 2; i++) assert(!(await api(get(b, "/code/" + code))).id);
  assert.equal((await api(get(a, "/" + id))).players.length, 1);
  await b.getByLabel("Código do convite").fill(code.toLowerCase());
  await button(b, "Entrar com código").click();
  await text(b, "Escolha seu personagem");
  await text(a, "Brisa");
  await layout(b, "waiting");
  await b.context().setOffline(true);
  try {
    await text(b, "Conexão interrompida. Reconectando…");
  } finally {
    await b.context().setOffline(false);
  }
  await b
    .getByText("Conexão interrompida. Reconectando…")
    .waitFor({ state: "hidden" });
  await api(post(b, "/api/lobby/" + id + "/close", {}), 403);
  a.once("dialog", (d) => d.accept());
  await button(a, "Encerrar sala").click();
  await Promise.all([text(a, "Sala encerrada"), text(b, "Sala encerrada")]);
  console.log("Public, legacy, ACL and live close OK");
  const password = randomUUID();
  const name = "Sentinelas " + randomUUID().slice(0, 6);
  const locked = await existingRoom(publicRoom.hostId, name, password);
  await a.goto(origin + "/lobby/" + locked.code);
  await text(a, "Escolha seu personagem");
  await layout(a, "host");
  await b.goto(origin + "/lobby");
  const card = b.locator("article").filter({ hasText: name });
  await card.waitFor();
  assert((await card.innerText()).includes("Com senha"));
  await layout(b, "mobile");
  await b.getByRole("link", { name: /Ver salas/ }).click();
  await layout(b, "cards");
  const directory = await get(b, "");
  assert.match(directory.headers()["cache-control"], /private, no-store/);
  const dto = (await api(directory)).rooms.find((r) => r.code === locked.code);
  assert.deepEqual(Object.keys(dto).sort(), [
    "capacity",
    "code",
    "difficulty",
    "isHost",
    "member",
    "mode",
    "name",
    "occupancy",
    "onlineCount",
    "protected",
    "status",
  ]);
  await b.getByLabel("Modalidade").selectOption("coop");
  await b.getByText(/Abrir minhas campanhas privadas/).waitFor();
  await b.getByLabel("Modalidade").selectOption("arena");
  await b.getByLabel("Dificuldade", { exact: true }).selectOption("adventurer");
  await b.getByRole("combobox", { name: "Status" }).selectOption("closed");
  await b.getByLabel("Ocupação").selectOption("available");
  await text(b, "Nenhuma sala para esses filtros.");
  await b.getByLabel("Ocupação").selectOption("all");
  const second = b.waitForResponse(
    (r) => r.url().includes("/api/lobby?") && r.url().includes("page=2"),
  );
  await button(b, "Próxima").click();
  assert((await (await second).json()).rooms.length > 0);
  await text(b, "Página 2");
  await b.locator("article").first().waitFor();
  await button(b, "Anterior").click();
  await b.getByRole("combobox", { name: "Status" }).selectOption("all");
  await card.getByRole("link").click();
  await button(b, "Entrar na sala").waitFor();
  await b.reload();
  await b.getByLabel("Senha da sala").fill("errada");
  await button(b, "Entrar na sala").click();
  await text(b, "Senha incorreta.");
  await layout(b, "password");
  await api(get(b, "/" + locked.id), 404);
  await b.getByLabel("Senha da sala").fill(password);
  await button(b, "Entrar na sala").click();
  await text(b, "Escolha seu personagem");
  await b.reload();
  await text(b, "Escolha seu personagem");
  await api(post(b, "/api/lobby/" + locked.id + "/start", {}), 403);
  assert.equal(await button(b, "Começar arena").count(), 0);
  console.log("Filters, pagination, password, reentry OK");
  for (const p of [a, b]) {
    await p
      .getByRole("button", { name: /Herói / })
      .first()
      .click();
    await button(p, "Estou pronto").click();
  }
  await button(a, "Começar arena").click();
  await Promise.all(
    [a, b].map((p) => p.waitForURL(/\/arena\/arena_/, { timeout: 25000 })),
  );
  assert.equal(a.url(), b.url());
  const arenaPath = "/api" + new URL(a.url()).pathname;
  const state = await api(a.request.get(origin + arenaPath));
  const actor = state.combat.combatants.find(
    (c) => c.id === state.combat.initiative[state.combat.turnIndex].id,
  );
  const current = actor.ownerId === state.you ? a : b;
  const action = { type: "end-turn", actorId: actor.id };
  await api(post(current === a ? b : a, arenaPath + "/action", action), 403);
  current.setDefaultTimeout(45000);
  const response = current.waitForResponse(
    (r) => r.url() === origin + arenaPath + "/action",
  );
  await current.getByRole("button", { name: /^Encerrar( turno)?$/ }).click();
  const after = await api(response);
  assert(after.version > state.version);
  assert.equal(
    (await api(b.request.get(origin + arenaPath))).version,
    after.version,
  );
  await b.goto(origin + "/lobby/" + locked.code);
  await b.waitForURL(a.url());
  console.log(
    "Same Arena, wrong actor rejected, first turn advanced and running room resumed",
  );
  await a.goto(origin + "/lobby");
  await a.locator("article").first().waitFor();
  await layout(a, "desktop");
  for (const path of ["/campaign", "/monsters"]) {
    assert.equal((await a.goto(origin + path)).status(), 200);
    await a.locator("h1").first().waitFor();
  }
  console.log("Campaign and monsters smoke OK");
  const limited = await existingRoom(publicRoom.hostId, "Limite", randomUUID());
  await b.goto(origin + "/lobby/" + limited.code);
  await button(b, "Entrar na sala").waitFor();
  for (let n = 0; n < 5; n++) {
    await api(
      post(b, "/api/lobby/join", { code: limited.code, password: "incorrect" }),
      403,
    );
  }
  await b.getByLabel("Senha da sala").fill("incorrect");
  await button(b, "Entrar na sala").click();
  await b.getByText(/Aguarde .* segundos/).waitFor();
  const revoke = await api(post(a, "/api/lobby", {}));
  await b.goto(origin + "/lobby/" + revoke.code);
  await text(b, "Escolha seu personagem");
  await api(post(b, "/api/lobby/" + revoke.id + "/leave", {}));
  await text(b, "Sala indisponível");
  assert.equal(await button(b, "Estou pronto").count(), 0);
  console.log("Browser recovery, 429 and revoked membership OK");
}
try {
  await run();
} catch (error) {
  for (const p of pages) console.error(new URL(p.url()).pathname);
  // Playwright diagnostics can contain full request headers and cookies.
  console.error(
    error.name,
    error.code,
    error.stack
      ?.split("\n")
      .filter(
        (line) =>
          line.trim().startsWith("at ") && line.includes("lobby-e2e.mjs"),
      ),
  );
  process.exitCode = 1;
} finally {
  await browser.close();
}
