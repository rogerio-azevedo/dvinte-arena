import { existingRoom } from "./lobby-fixture.mjs";
import assert from "node:assert/strict";
const url = "http://127.0.0.1:3478",
  alt = "http://127.0.0.1:3479";
assert.equal(process.env.BETTER_AUTH_URL, url);
assert.equal(new URL(process.env.DATABASE_URL).hostname, "127.0.0.1");
assert.equal(new URL(process.env.DATABASE_URL).pathname, "/lobbyqa");
const send = (base, path, cookie, data) =>
  fetch(base + "/api/" + path, {
    headers: { "content-type": "application/json", origin: base, cookie },
    redirect: "error",
    method: data ? "POST" : "GET",
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(65000),
  });
async function account() {
  const r = await send(url, "auth/sign-up/email", "", {
    email: crypto.randomUUID() + "@example.invalid",
    name: "Synthetic",
    password: crypto.randomUUID(),
  });
  assert.equal(r.status, 200);
  return r.headers
    .getSetCookie()
    .map((s) => s.split(";")[0])
    .join("; ");
}
const [a, b] = await Promise.all([account(), account()]);
const password = crypto.randomUUID();
const res = await send(url, "lobby", a, { password });
assert.equal(res.status, 503);
const pub = await (await send(url, "lobby", a, {})).json();
const { code } = await existingRoom(pub.hostId, "Stream", password);
const trials = await Promise.all(
  Array.from({ length: 8 }, (_, i) =>
    send(i % 2 ? alt : url, "lobby/join", b, { code, password: "incorrect" }),
  ),
);
console.log(trials.map((r) => r.status));
assert.equal(
  trials.filter(
    (r) => r.status === 429 && Number(r.headers.get("retry-after")) > 0,
  ).length,
  3,
);
const resp = await send(alt, "lobby/join", b, { code: pub.code });
assert.equal(resp.status, 200);
const path = "lobby/" + pub.id;
const stream = await send(url, path + "/stream", b);
assert.equal(stream.status, 200);
const reader = stream.body.getReader();
assert.match(
  new TextDecoder().decode((await reader.read()).value),
  /^data: 2\n\n$/,
);
assert.equal((await send(alt, path + "/leave", b, {})).status, 200);
assert((await reader.read()).done);
assert.equal((await send(url, path + "/stream", b)).status, 404);
console.log("Live ACL revocation, distributed rate and retry OK");
const start = Date.now();
const full = await (await send(alt, path + "/stream", a)).text();
assert.match(full, /^data: 3\n\n(event: presence\ndata: ping\n\n)*$/);
assert(Date.now() - start > 48000);
const back = await send(url, path + "/stream", a);
assert.equal(back.status, 200);
await back.body.cancel();
console.log("Timeout and reconnect OK");
