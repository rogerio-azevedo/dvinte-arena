// Test-only adapter for the Neon driver's WebSocket transport. Never import from app code.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { connect } from "node:net";
import { fileURLToPath } from "node:url";

const target = new URL(process.env.DATABASE_URL);
assert.equal(target.host, "127.0.0.1:56472");
assert.equal(target.pathname, "/lobbyqa");
assert.equal(target.search, "");
assert.equal(target.username, "lobbyqa");
assert.equal(process.env.BETTER_AUTH_URL, "http://127.0.0.1:3478");
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { WebSocketServer } = createRequire(import.meta.url)("ws");
  new WebSocketServer({
    host: "127.0.0.1",
    port: 56473,
    verifyClient: ({ req }) => !req.headers.origin,
  }).on("connection", (client) => {
    const pg = connect(56472, "127.0.0.1");
    client
      .on("message", (data) => pg.write(data))
      .on("error", () => pg.destroy())
      .on("close", () => pg.destroy());
    pg.on("data", (data) => client.send(data))
      .on("error", () => client.close())
      .on("close", () => client.close());
  });
} else {
  const Native = globalThis.WebSocket;
  globalThis.WebSocket = class extends Native {
    constructor(url, ...args) {
      assert.equal(String(url), "wss://127.0.0.1/v2");
      super("ws://127.0.0.1:56473", ...args);
    }
  };
}
