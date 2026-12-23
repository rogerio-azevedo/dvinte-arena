import { shuffleTeams, startPvpCombat, validTeams, type PvpTeams } from "@/lib/game/pvp";
import { isLobbyOnline, LOBBY_HEARTBEAT_MS } from "./lobby-presence";
import { and, eq, inArray, isNull, lt, sql, type SQL } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  arena as arenaTable,
  character,
  lobby,
  lobbyAttempt,
  lobbyPlayer,
  user,
} from "@/lib/db/schema";
import type { CharacterBuild } from "@/lib/rules/types";
import { newCode, newId } from "./ids";
import type { LobbyRecord } from "./models";
import { lobbyView, type LobbyView } from "./lobby-view";

import { startArenaCombat } from "@/lib/game/arena-session";
import { createArena } from "./arenas";
import {
  hashPassword,
  LobbyError,
  matchesPassword,
  roomOptions,
  roomPassword,
  roomCode,
} from "./lobby-input";
import { reserveAttempt } from "./lobby-attempts";
import {
  assignCharacter,
  canStartLobby,
  joinLobby,
  leaveLobby,
  LOBBY_COUNTDOWN_MS,
  MAX_LOBBY_PLAYERS,
  toggleReady,
  type LobbyRuleResult,
} from "./lobby-rules";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

function toRecord(
  row: typeof lobby.$inferSelect,
  players: (typeof lobbyPlayer.$inferSelect)[],
): LobbyRecord {
  const ordered = [...players].sort(
    (a, b) => a.joinedAt.getTime() - b.joinedAt.getTime(),
  );
  const characterIds: Record<string, string> = {};
  const readyIds: string[] = [];
  for (const player of ordered) {
    if (player.characterId) characterIds[player.userId] = player.characterId;
    if (player.ready) readyIds.push(player.userId);
  }
  return {
    pvpTeams: row.pvpTeams ?? undefined,
    id: row.id,
    code: row.code,
    name: row.name ?? undefined,
    protected: row.passwordHash !== null,
    hostId: row.hostId,
    playerIds: ordered.map((player) => player.userId),
    characterIds,
    lastSeenAt: Object.fromEntries(ordered.flatMap(player => player.lastSeenAt ? [[player.userId, player.lastSeenAt.getTime()]] : [])),
    readyIds,
    status: row.status,
    arenaId: row.arenaId ?? undefined,
    startsAt: row.startsAt ? row.startsAt.getTime() : undefined,
    version: row.version,
  };
}

async function view(
  tx: Tx,
  record: LobbyRecord,
  you: string,
): Promise<LobbyView> {
  const users =
    record.playerIds.length === 0
      ? []
      : await tx
          .select({ id: user.id, name: user.name })
          .from(user)
          .where(inArray(user.id, record.playerIds));
  const characterIds = Object.values(record.characterIds);
  const builds: CharacterBuild[] =
    characterIds.length === 0
      ? []
      : (
          await tx
            .select()
            .from(character)
            .where(inArray(character.id, characterIds))
        ).map((row) => ({ ...row.build, id: row.id, ownerId: row.ownerId }));
  return lobbyView(record, { users, characters: builds }, you);
}

function check(result: LobbyRuleResult) {
  if (!result.ok) throw new LobbyError(result.error, result.status);
}

function missing(): never {
  throw new LobbyError("Sala não encontrada ou acesso revogado.", 404);
}

async function readRoom(tx: Tx, where: SQL, lock = false) {
  const query = tx.select().from(lobby).where(where);
  const [row] = await (lock ? query.for("update") : query);
  if (!row) missing();
  const players = await tx
    .select()
    .from(lobbyPlayer)
    .where(eq(lobbyPlayer.lobbyId, row.id))
    .orderBy(lobbyPlayer.joinedAt, lobbyPlayer.userId);
  return { room: toRecord(row, players), hash: row.passwordHash };
}

export async function roomDetails(
  userId: string,
  key: { code: string } | { id: string },
) {
  return db.transaction(
    async (tx) => {
      const byCode = "code" in key;
      const { room } = await readRoom(
        tx,
        byCode ? eq(lobby.code, roomCode(key.code)) : eq(lobby.id, key.id),
      );
      if (room.playerIds.includes(userId)) return view(tx, room, userId);
      if (!byCode) missing();
      return {
        code: room.code,
        name: room.name ?? `Sala ${room.code}`,
        protected: room.protected,
        status:
          room.status === "open" && room.playerIds.length >= MAX_LOBBY_PLAYERS
            ? "full"
            : room.status,
        join: "POST /api/lobby/join",
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

export async function createLobby(
  userId: string,
  data: Record<string, unknown>,
) {
  const { name, password } = roomOptions(data);
  await reserveAttempt(userId);
  const passwordHash = password ? await hashPassword(password) : null;
  return db.transaction(async (tx) => {
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = newCode();
      if (code.length !== 4) continue;
      const [row] = await tx
        .insert(lobby)
        .values({
          id: newId("lobby"),
          code,
          hostId: userId,
          status: "open",
          name,
          passwordHash,
        })
        .onConflictDoNothing()
        .returning({ id: lobby.id });
      if (!row) continue;
      await tx.insert(lobbyPlayer).values({ lobbyId: row.id, userId });
      const { room } = await readRoom(tx, eq(lobby.id, row.id));
      return view(tx, room, userId);
    }
    throw new LobbyError("Tente criar a sala novamente.", 503);
  });
}

async function persist(tx: Tx, room: LobbyRecord) {
  room.version++;
  await tx
    .update(lobby)
    .set({
      status: room.status,
      hostId: room.hostId,
      version: room.version,
      arenaId: room.arenaId ?? null,
      pvpTeams: room.pvpTeams ?? null,
      startsAt: room.startsAt ? new Date(room.startsAt) : null,
      updatedAt: sql`clock_timestamp()`,
    })
    .where(eq(lobby.id, room.id));
}

export async function enterRoom(userId: string, data: Record<string, unknown>) {
  const code = roomCode(data.code);
  if (Object.keys(data).some((key) => !["code", "password"].includes(key)))
    throw new LobbyError("Pedido inválido.");
  const [target] = await db
    .select({
      id: lobby.id,
      hash: lobby.passwordHash,
      member: lobbyPlayer.userId,
      status: lobby.status,
    })
    .from(lobby)
    .leftJoin(
      lobbyPlayer,
      and(eq(lobbyPlayer.lobbyId, lobby.id), eq(lobbyPlayer.userId, userId)),
    )
    .where(eq(lobby.code, code));
  if (!target) missing();
  // Verify outside the room lock. Bind proof to both row and verifier at commit.
  let verified = false;
  if (!target.member && target.status === "open" && target.hash !== null) {
    const password = roomPassword(data.password);
    if (!password) throw new LobbyError("Informe a senha da sala.", 403);
    await reserveAttempt(userId, target.id);
    verified = await matchesPassword(password, target.hash);
    if (!verified) throw new LobbyError("Senha incorreta.", 403);
  }
  return db.transaction(async (tx) => {
    const { room, hash } = await readRoom(tx, eq(lobby.id, target.id), true);
    if (room.playerIds.includes(userId)) return view(tx, room, userId);
    if (room.status === "closed") throw new LobbyError("Sala encerrada.", 409);
    const joined = joinLobby(room, userId);
    if (!joined.ok) throw new LobbyError(joined.error, 409);
    if (hash !== null && (!verified || hash !== target.hash))
      throw new LobbyError("Informe a senha da sala.", 403);
    await tx
      .insert(lobbyPlayer)
      .values({ lobbyId: room.id, userId, joinedAt: sql`clock_timestamp()` });
    if (room.pvpTeams) {
      room.pvpTeams = {};
      room.readyIds = [];
      await tx.update(lobbyPlayer).set({ ready: false }).where(eq(lobbyPlayer.lobbyId, room.id));
    }
    await persist(tx, room);
    return view(tx, room, userId);
  });
}

export async function heartbeatRoom(userId: string, id: string) {
  return db.transaction(async tx => {
    const { room } = await readRoom(tx, eq(lobby.id, id), true);
    if (!room.playerIds.includes(userId)) missing();
    if (room.status !== "open") return view(tx, room, userId);
    const last = room.lastSeenAt?.[userId];
    const now = Date.now();
    if (last === undefined || now - last >= LOBBY_HEARTBEAT_MS / 2) {
      const stale = !isLobbyOnline(last, now);
      await tx.update(lobbyPlayer).set({
        lastSeenAt: new Date(now),
        ...(stale ? { ready: false } : {}),
      }).where(and(eq(lobbyPlayer.lobbyId, id), eq(lobbyPlayer.userId, userId)));
      if (stale && room.readyIds.includes(userId)) {
        room.readyIds = room.readyIds.filter(id => id !== userId);
        await persist(tx, room);
      }
      room.lastSeenAt = { ...room.lastSeenAt, [userId]: now };
    }
    return view(tx, room, userId);
  });
}

async function start(tx: Tx, room: LobbyRecord, userId: string) {
  check(canStartLobby(room, userId));
  if (room.playerIds.some(id => !isLobbyOnline(room.lastSeenAt?.[id])))
    throw new LobbyError("Todos os inscritos precisam estar online para começar.", 409);
  const rows = await tx
    .select()
    .from(character)
    .where(
      and(
        inArray(character.id, Object.values(room.characterIds)),
        isNull(character.deletedAt),
      ),
    )
    .for("share");
  const builds = room.playerIds.map((ownerId) => {
    const row = rows.find(
      (item) =>
        item.id === room.characterIds[ownerId] && item.ownerId === ownerId,
    );
    if (!row)
      throw new LobbyError("Cada jogador precisa de um personagem válido.");
    return { ...row.build, id: row.id, ownerId };
  });
  const seed = Date.now() % 100000;
  if (room.pvpTeams && !validTeams(room.playerIds, room.pvpTeams))
    throw new LobbyError("Divida a sala em dois times de 1, 2 ou 3 jogadores.");
  const { combat, title } = room.pvpTeams
    ? { combat: startPvpCombat(builds, room.pvpTeams, seed), title: "PvP · Azul × Vermelho" }
    : startArenaCombat({ builds, stage: 1, seed });
  const arena = await createArena(
    {
      id: newId("arena"),
      lobbyId: room.id,
      mode: room.pvpTeams ? "pvp" : "multiplayer",
      stage: 1,
      seed,
      title,
      combat,
      builds,
    },
    tx,
  );
  room.status = "running";
  room.arenaId = arena.id;
  room.startsAt = Date.now() + LOBBY_COUNTDOWN_MS;
}

export type RoomAction = "character" | "ready" | "leave" | "close" | "start" | "pvp" | "rematch";

export async function changeRoom(
  userId: string,
  id: string,
  action: RoomAction,
  characterId?: unknown,
) {
  return db.transaction(async (tx) => {
    const { room } = await readRoom(tx, eq(lobby.id, id), true);
    if (!room.playerIds.includes(userId)) missing();
    if ((action === "start" || action === "close" || action === "pvp" || action === "rematch") && room.hostId !== userId)
      throw new LobbyError("Apenas o anfitrião pode fazer isso.", 403);
    const player = and(
      eq(lobbyPlayer.lobbyId, id),
      eq(lobbyPlayer.userId, userId),
    );
    async function resetReady() {
      room.readyIds = [];
      await tx.update(lobbyPlayer).set({ ready: false }).where(eq(lobbyPlayer.lobbyId, id));
    }
    switch (action) {
      case "pvp": {
        if (room.status !== "open") throw new LobbyError("O jogo já começou.", 409);
        if (characterId === "off") room.pvpTeams = undefined;
        else if (characterId === "on") room.pvpTeams = {};
        else if (characterId === "random" || characterId === "balanced") {
          if (!room.pvpTeams || ![2, 4, 6].includes(room.playerIds.length)) throw new LobbyError("PvP requer 2, 4 ou 6 jogadores.");
          const ids = Object.values(room.characterIds);
          const rows = ids.length ? await tx.select().from(character).where(inArray(character.id, ids)) : [];
          const players = room.playerIds.map(id => ({id, level: rows.find(r => r.ownerId === id && r.id === room.characterIds[id] && !r.deletedAt)?.build.level ?? 0}));
          if (characterId === "balanced" && players.some(p => !p.level)) throw new LobbyError("Cada jogador precisa escolher seu herói antes de equilibrar.");
          room.pvpTeams = shuffleTeams(players, characterId === "balanced");
        } else if (room.pvpTeams && typeof characterId === "object" && characterId !== null) {
          const { playerId, side } = characterId as { playerId?: string; side?: string };
          if (!playerId || !room.playerIds.includes(playerId) || (side !== "azul" && side !== "vermelho")) throw new LobbyError("Time inválido.");
          room.pvpTeams = { ...room.pvpTeams, [playerId]: side } satisfies PvpTeams;
        } else throw new LobbyError("Configuração PvP inválida.");
        await resetReady();
        break;
      }
      case "rematch": {
        if (!room.pvpTeams || room.status !== "running" || !room.arenaId) throw new LobbyError("Sem partida PvP para revanche.");
        const [finished] = await tx.select().from(arenaTable).where(eq(arenaTable.id, room.arenaId));
        if (finished?.mode !== "pvp" || finished.status === "active") throw new LobbyError("A partida ainda está em andamento.", 409);
        room.status = "open";
        room.arenaId = undefined;
        room.startsAt = undefined;
        await resetReady();
        break;
      }
      case "leave":
        check(leaveLobby(room, userId));
        await tx.delete(lobbyPlayer).where(player);
        if (room.pvpTeams) { room.pvpTeams = {}; await resetReady(); }
        break;
      case "character": {
        if (typeof characterId !== "string")
          throw new LobbyError("Personagem inválido.");
        const [owned] = await tx
          .select({ id: character.id })
          .from(character)
          .where(
            and(
              eq(character.id, characterId),
              eq(character.ownerId, userId),
              isNull(character.deletedAt),
            ),
          )
          .for("share");
        if (!owned) throw new LobbyError("Personagem não encontrado.", 404);
        check(assignCharacter(room, userId, characterId));
        await tx
          .update(lobbyPlayer)
          .set({ characterId, ready: false })
          .where(player);
        if (room.pvpTeams) await resetReady();
        break;
      }
      case "ready":
        if (!isLobbyOnline(room.lastSeenAt?.[userId])) throw new LobbyError("Aguarde reconectar à sala antes de marcar pronto.", 409);
        check(toggleReady(room, userId));
        await tx
          .update(lobbyPlayer)
          .set({ ready: room.readyIds.includes(userId) })
          .where(player);
        break;
      case "close":
        if (room.status === "running")
          throw new LobbyError("A arena já começou.", 409);
        if (room.status === "closed") return view(tx, room, userId);
        room.status = "closed";
        break;
      case "start":
        if (room.status === "running" && room.arenaId)
          return view(tx, room, userId);
        await start(tx, room, userId);
        break;
    }
    await persist(tx, room);
    return action === "leave" ? { left: true } : view(tx, room, userId);
  });
}

export async function closeStaleLobbies(maxAgeMs = 24 * 60 * 60 * 1000) {
  const cutoff = new Date(Date.now() - maxAgeMs);
  const closed = await db
    .update(lobby)
    .set({
      status: "closed",
      version: sql`${lobby.version}+1`,
      updatedAt: new Date(),
    })
    .where(and(eq(lobby.status, "open"), lt(lobby.updatedAt, cutoff)))
    .returning({ id: lobby.id });
  await db
    .delete(lobbyAttempt)
    .where(lt(lobbyAttempt.windowStart, sql`now() - interval '1 day'`));
  return closed.length;
}
