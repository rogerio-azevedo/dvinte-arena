// Integration check for an isolated, already migrated database. Leaves synthetic rows for inspection.
import assert from "node:assert/strict";
import { eq, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  arena,
  arenaParticipant,
  lobby,
  lobbyAttempt,
  user,
} from "@/lib/db/schema";
import {
  createLobby,
  heartbeatRoom,
  changeRoom,
  roomDetails,
  enterRoom,
  closeStaleLobbies,
} from "@/lib/server/lobbies";
import { listRooms } from "@/lib/server/lobby-directory";
import { reserveAttempt } from "@/lib/server/lobby-attempts";
import { generateCharacter } from "@/lib/game/generate-character";
import { upsertCharacter } from "@/lib/server/characters";

async function run() {
  const url = new URL(process.env.DATABASE_URL!);
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.pathname, "/lobbyqa");
  assert.equal(url.search, "");
  const ids = Array.from({ length: 8 }, () => crypto.randomUUID());
  const [a, b, c] = ids;
  await db
    .insert(user)
    .values(
      ids.map((id) => ({
        id,
        email: id + "@example.invalid",
        name: "synthetic@example.invalid",
      })),
    );
  const room = await createLobby(a, {});
  const { code, id } = room;
  const guest = await roomDetails(b, { code });
  assert(!("id" in guest));
  await assert.rejects(roomDetails(b, { id }), { status: 404 });
  await Promise.all(ids.slice(1, 5).map((uid) => enterRoom(uid, { code })));
  const last = await Promise.allSettled(
    ids.slice(5, 7).map((uid) => enterRoom(uid, { code })),
  );
  assert.equal(last.filter((r) => r.status === "fulfilled").length, 1);
  const full = await roomDetails(a, { id });
  assert("players" in full && full.players.length === 6);
  assert(
    (await listRooms(a, new URLSearchParams("status=full"))).rooms.some(
      (r) => r.code === code && r.member,
    ),
  );
  await changeRoom(a, id, "leave");
  const transfer = await roomDetails(b, { id });
  assert("hostId" in transfer && transfer.hostId === full.players[1].id);
  await assert.rejects(changeRoom(a, id, "ready"), { status: 404 });
  await changeRoom(transfer.hostId, id, "close");
  assert.equal((await roomDetails(b, { id })).status, "closed");

  const locked = await createLobby(a, { password: "Synthetic!" });
  const join = (password?: string) =>
    enterRoom(b, { code: locked.code, password });
  const list = await listRooms(b, new URLSearchParams());
  const summary = list.rooms.find((r) => r.code === locked.code);
  assert(summary?.protected && !summary.member && !summary.hostAlias);
  assert(!JSON.stringify(list).includes(a));
  await assert.rejects(join(), { status: 403 });
  const attempts = await Promise.allSettled(
    Array.from({ length: 9 }, () => join("incorrect")),
  );
  assert.equal(
    attempts.filter(
      (r) =>
        r.status === "rejected" &&
        r.reason.status === 429 &&
        r.reason.retryAfter > 0,
    ).length,
    4,
  );
  await assert.rejects(roomDetails(b, { id: locked.id }), { status: 404 });
  await db
    .update(lobbyAttempt)
    .set({ windowStart: sql`now()-interval '6 minutes'` })
    .where(eq(lobbyAttempt.userId, b));
  await join("Synthetic!");
  await join();
  const ceiling = await Promise.allSettled(
    Array.from({ length: 23 }, (_, i) => reserveAttempt(c, String(i))),
  );
  assert.equal(ceiling.filter((r) => r.status === "fulfilled").length, 20);
  const heroes = [a, b].map((uid, i) => ({
    ...generateCharacter({ classId: "fighter", level: 1, seed: i + 1 }),
    id: "pc_" + uid,
  }));
  for (const [i, uid] of [a, b].entries()) {
    assert((await upsertCharacter(uid, heroes[i])).ok);
    await changeRoom(uid, locked.id, "character", heroes[i].id);
    await heartbeatRoom(uid, locked.id);
    await changeRoom(uid, locked.id, "ready");
  }
  await assert.rejects(changeRoom(b, locked.id, "character", heroes[0].id), {
    status: 404,
  });
  await assert.rejects(changeRoom(b, locked.id, "start"), { status: 403 });
  const starts = await Promise.all(
    [1, 2].map(() => changeRoom(a, locked.id, "start")),
  );
  const arenas = await db
    .select()
    .from(arena)
    .where(eq(arena.lobbyId, locked.id));
  assert.equal(arenas.length, 1);
  assert(starts.every((r) => "arenaId" in r && r.arenaId === arenas[0].id));
  assert.equal(
    (
      await db
        .select()
        .from(arenaParticipant)
        .where(eq(arenaParticipant.arenaId, arenas[0].id))
    ).length,
    2,
  );
  await assert.rejects(changeRoom(b, locked.id, "start"), { status: 403 });
  await assert.rejects(changeRoom(b, locked.id, "close"), { status: 403 });
  await assert.rejects(changeRoom(a, locked.id, "close"), { status: 409 });
  const stale = await createLobby(c, {});
  await db
    .update(lobby)
    .set({ updatedAt: new Date(0) })
    .where(eq(lobby.id, stale.id));
  await closeStaleLobbies();
  const closed = await roomDetails(c, { id: stale.id });
  assert(
    "version" in closed && closed.version === 2 && closed.status === "closed",
  );
  console.log("PostgreSQL lobby checks passed");
}
run()
  .catch((error) => {
    console.error(
      error.name,
      error.message.split("\n")[0],
      error.cause?.code,
      error.stack
        ?.split("\n")
        .filter((line: string) => line.includes("scripts/lobby-postgres")),
    );
    process.exitCode = 1;
  })
  .finally(() => db.$client.end());
