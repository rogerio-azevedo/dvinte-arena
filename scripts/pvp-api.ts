import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { generateCharacter } from "../lib/game/generate-character";

const origin = "http://127.0.0.1:3478";
assert.equal(process.env.BETTER_AUTH_URL, origin);
const db = new URL(process.env.DATABASE_URL!);
assert.equal(db.href, "postgresql://lobbyqa@127.0.0.1:56472/lobbyqa");
async function api(path: string, cookie?: string, data?: object, status = 200) {
  const res = await fetch(origin + path, {
    method: data ? "POST" : "GET",
    headers: { origin, ...(cookie ? { cookie } : {}), "content-type": "application/json" },
    ...(data ? { body: JSON.stringify(data) } : {}),
  });
  const body = await res.json();
  assert.equal(res.status, status, path + " " + JSON.stringify(body).slice(0, 300));
  return { body, cookie: res.headers.getSetCookie()[0]?.split(";")[0] };
}
async function run() {
  const teamCount = Number(process.env.PVP_TEST_PLAYERS ?? 4);
  assert([2,4,6].includes(teamCount));
  const players = await Promise.all(Array.from({length:teamCount + 1},(_,i)=>i).map(async i => {
    const login = await api("/api/auth/sign-up/email", undefined, {
      name: "Teste PvP " + i, email: randomUUID() + "@example.invalid", password: randomUUID(),
    });
    const hero = { ...generateCharacter({level: i + 1, classId: "fighter", seed: i+1}), id: "pc_" + randomUUID(), name: "Herói " + i };
    await api("/api/characters", login.cookie, hero);
    return { id: login.body.user.id as string, cookie: login.cookie, hero };
  }));
  const [host, second] = players;
  const members = players.slice(0, teamCount);
  const outsider = players[teamCount];
  const { body: room } = await api("/api/lobby", host.cookie, { name: "Prova PvP" });
  const base = "/api/lobby/" + room.id;
  for (const p of members.slice(1)) await api("/api/lobby/join", p.cookie, { code: room.code });
  await api(base + "/pvp", second.cookie, {characterId:"on"}, 403);
  await api(base + "/pvp", host.cookie, {characterId:"on"});
  for (const p of members) {
    await api(base + "/character", p.cookie, {characterId:p.hero.id});
  }
  await api(base + "/presence", outsider.cookie, {}, 404);
  assert.equal((await api(base, host.cookie)).body.onlineCount, teamCount);
  for (const p of members) await api(base + "/presence", p.cookie, {});
  assert.equal((await api(base, host.cookie)).body.onlineCount, teamCount);
  await api(base + "/ready", second.cookie, {});
  const {body: shuffled} = await api(base + "/pvp", host.cookie, {characterId:"balanced"});
  assert.deepEqual(shuffled.readyIds, []);
  assert.equal(Object.values(shuffled.pvpTeams).filter(x=>x==="azul").length, teamCount / 2);
  await api(base + "/start", host.cookie, {}, 400);
  for (const p of members) await api(base + "/ready", p.cookie, {});
  assert.match(room.id, /^[a-z0-9_]+$/);
  assert.match(second.id, /^[a-zA-Z0-9_-]+$/);
  execFileSync("psql", [db.href, "-v", "ON_ERROR_STOP=1", "-c", `update lobby_player set last_seen_at=now()-interval '3 minutes' where lobby_id='${room.id}' and user_id='${second.id}'`]);
  const {body: expired} = await api(base, host.cookie);
  assert.equal(expired.onlineCount, teamCount - 1);
  assert(!expired.playerIds.includes(second.id));
  assert(!expired.readyIds.includes(second.id));
  assert.equal(expired.hostId, host.id);
  await api(base + "/start", host.cookie, {}, 400);
  await api("/api/lobby/join", second.cookie, { code: room.code });
  await api(base + "/character", second.cookie, { characterId: second.hero.id });
  const {body: reshuffled} = await api(base + "/pvp", host.cookie, { characterId: "balanced" });
  for (const p of members) await api(base + "/ready", p.cookie, {});

  const {body: running} = await api(base + "/start", host.cookie, {});
  await api(base + "/pvp", host.cookie, {characterId:"random"}, 409);
  await api(base + "/rematch", host.cookie, {}, 409);
  const fight = "/api/arena/" + running.arenaId;
  let { body: now } = await api(fight, second.cookie);
  assert.equal(now.mode, "pvp");
  const seen = new Set<string>();
  for (let i = 0; i < teamCount; i++) {
    const actor = now.combat.combatants.find((u: {id:string}) => u.id === now.combat.initiative[now.combat.turnIndex].id);
    seen.add(actor.team);
    const action = {type:"end-turn", actorId: actor.id};
    if (!i) await api(fight + "/action", outsider.cookie, action, 404);
    ({body: now} = await api(fight + "/action", players.find(p => p.id === actor.ownerId)!.cookie, action));
  }
  assert.deepEqual(seen, new Set(["party", "monsters"]));
  assert.equal(now.combat.round, 2);
  await api(fight + "/reward", host.cookie, {}, 409);
  // Force a completed fixture only after real turns, preserving app API behavior and using only disposable DB.
  assert.match(running.arenaId, /^[a-z0-9_]+$/);
  execFileSync("psql", [db.href, "-v", "ON_ERROR_STOP=1", "-c", `update arena set status='party_won', combat=jsonb_set(combat,'{status}','"party_won"') where id='${running.arenaId}'`]);
  await api(base + "/rematch", second.cookie, {}, 403);
  const {body: again} = await api(base + "/rematch", host.cookie, {});
  assert.equal(again.code, room.code);
  assert.equal(again.status, "open");
  assert.equal(again.arenaId, undefined);
  // The rejoined player causes a new shuffle; compare against the teams that actually entered the match.
  assert.deepEqual(again.pvpTeams, reshuffled.pvpTeams);
  assert.deepEqual(again.readyIds, []);
  console.log(`PvP ${teamCount/2}×${teamCount/2}: real human turns, presence expiry/reconnect + ACL, rematch and no rewards.`);
}
void run().catch(err => { console.error(err); process.exitCode = 1; });
