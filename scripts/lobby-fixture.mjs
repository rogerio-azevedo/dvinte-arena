// Synthetic legacy records for exercising mandatory join checks with creation disabled.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
export async function existingRoom(hostId, name, password) {
  const url = new URL(process.env.DATABASE_URL);
  assert.equal(url.host, "127.0.0.1:56472");
  assert.equal(url.pathname, "/lobbyqa");
  assert.equal(url.search, "");
  assert.equal(url.username, "lobbyqa");
  assert.equal(process.env.BETTER_AUTH_URL, "http://127.0.0.1:3478");
  const { db } = require("../lib/db/client.ts");
  const { user } = require("../lib/db/schema/index.ts");
  const { eq } = require("drizzle-orm");
  const { createLobby } = require("../lib/server/lobbies.ts");
  const [account] = await db
    .select({ email: user.email })
    .from(user)
    .where(eq(user.id, hostId));
  assert(account.email.endsWith("@example.invalid"));
  return createLobby(hostId, { name, password });
}
