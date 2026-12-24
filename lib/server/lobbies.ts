import { shuffleTeams, startPvpCombat, validTeams, type PvpTeams } from "@/lib/game/pvp";
import {
  isLobbyOnline,
  LOBBY_HEARTBEAT_MS,
  LOBBY_PRESENCE_TTL_MS,
} from "./lobby-presence";
import { and, eq, inArray, isNull, lt, ne, sql, type SQL } from "drizzle-orm";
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
    difficulty: row.difficulty ?? "adventurer",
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
  nowMs?: number,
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
  return lobbyView(record, { users, characters: builds }, you, nowMs);
}

function check(result: LobbyRuleResult) {
  if (!result.ok) throw new LobbyError(result.error, result.status);
}

function missing(): never {
  throw new LobbyError("Sala não encontrada ou acesso revogado.", 404);
}

function expiredPlayerSql() {
  return sql`(${lobbyPlayer.lastSeenAt} is null or ${lobbyPlayer.lastSeenAt} <= clock_timestamp() - (${LOBBY_PRESENCE_TTL_MS} * interval '1 millisecond'))`;
}

async function readRoom(tx: Tx, where: SQL, lock = false) {
  const query = tx
    .select({
      row: lobby,
      nowMs: sql<string>`extract(epoch from clock_timestamp()) * 1000`,
    })
    .from(lobby)
    .where(where);
  const [found] = await (lock ? query.for("update") : query);
  if (!found) missing();
  const players = await tx
    .select()
    .from(lobbyPlayer)
    .where(eq(lobbyPlayer.lobbyId, found.row.id))
    .orderBy(lobbyPlayer.joinedAt, lobbyPlayer.userId);
  return {
    row: found.row,
    room: toRecord(found.row, players),
    hash: found.row.passwordHash,
    nowMs: Math.trunc(Number(found.nowMs)),
  };
}

async function pruneRoomPlayersTx(
  tx: Tx,
  row: typeof lobby.$inferSelect,
): Promise<{ deleted: boolean; changed: boolean }> {
  if (row.status !== "open") return { deleted: false, changed: false };
  const removed = await tx
    .delete(lobbyPlayer)
    .where(and(eq(lobbyPlayer.lobbyId, row.id), expiredPlayerSql()))
    .returning({ userId: lobbyPlayer.userId });
  const remaining = await tx
    .select()
    .from(lobbyPlayer)
    .where(eq(lobbyPlayer.lobbyId, row.id))
    .orderBy(lobbyPlayer.joinedAt, lobbyPlayer.userId);
  if (remaining.length === 0) {
    await tx.delete(lobby).where(eq(lobby.id, row.id));
    return { deleted: true, changed: true };
  }
  if (removed.length === 0) return { deleted: false, changed: false };
  const nextHostId = remaining.some((player) => player.userId === row.hostId)
    ? row.hostId
    : remaining[0].userId;
  const nextPvpTeams = row.pvpTeams ? {} : null;
  if (row.pvpTeams) {
    await tx
      .update(lobbyPlayer)
      .set({ ready: false })
      .where(eq(lobbyPlayer.lobbyId, row.id));
  }
  await tx
    .update(lobby)
    .set({
      hostId: nextHostId,
      pvpTeams: nextPvpTeams,
      version: row.version + 1,
      updatedAt: sql`clock_timestamp()`,
    })
    .where(eq(lobby.id, row.id));
  return { deleted: false, changed: true };
}

async function pruneOpenLobby(
  id: string,
  options?: { skipLocked?: boolean },
): Promise<{ deleted: boolean; changed: boolean }> {
  return db.transaction(async (tx) => {
    const query = tx.select().from(lobby).where(eq(lobby.id, id));
    const [row] = await (options?.skipLocked
      ? query.for("update", { skipLocked: true })
      : query.for("update"));
    if (!row) return { deleted: true, changed: false };
    return pruneRoomPlayersTx(tx, row);
  });
}

export async function pruneOpenLobbies(): Promise<{
  deleted: number;
  pruned: number;
}> {
  const candidates = await db.execute<{ id: string }>(sql`
    select l.id
    from lobby l
    where l.status = 'open'
      and (
        not exists (select 1 from lobby_player p where p.lobby_id = l.id)
        or exists (
          select 1
          from lobby_player p
          where p.lobby_id = l.id
            and (
              p.last_seen_at is null
              or p.last_seen_at <= clock_timestamp() - (${LOBBY_PRESENCE_TTL_MS} * interval '1 millisecond')
            )
        )
      )
    order by l.id
  `);
  let deleted = 0;
  let pruned = 0;
  for (const candidate of candidates.rows) {
    const result = await pruneOpenLobby(candidate.id, { skipLocked: true });
    if (result.deleted) deleted++;
    else if (result.changed) pruned++;
  }
  return { deleted, pruned };
}

async function leaveOtherOpenLobbies(userId: string, excludeLobbyId: string) {
  const others = await db
    .select({ id: lobby.id })
    .from(lobby)
    .innerJoin(lobbyPlayer, eq(lobbyPlayer.lobbyId, lobby.id))
    .where(
      and(
        eq(lobby.status, "open"),
        eq(lobbyPlayer.userId, userId),
        ne(lobby.id, excludeLobbyId),
      ),
    )
    .orderBy(lobby.id);
  for (const other of others) {
    await db.transaction(async (tx) => {
      const [row] = await tx
        .select()
        .from(lobby)
        .where(eq(lobby.id, other.id))
        .for("update");
      if (!row || row.status !== "open") return;
      const removedSelf = await tx
        .delete(lobbyPlayer)
        .where(
          and(
            eq(lobbyPlayer.lobbyId, other.id),
            eq(lobbyPlayer.userId, userId),
          ),
        )
        .returning({ userId: lobbyPlayer.userId });
      if (removedSelf.length === 0) return;
      await tx
        .delete(lobbyPlayer)
        .where(and(eq(lobbyPlayer.lobbyId, other.id), expiredPlayerSql()));
      const remaining = await tx
        .select()
        .from(lobbyPlayer)
        .where(eq(lobbyPlayer.lobbyId, other.id))
        .orderBy(lobbyPlayer.joinedAt, lobbyPlayer.userId);
      if (remaining.length === 0) {
        await tx.delete(lobby).where(eq(lobby.id, other.id));
        return;
      }
      const nextHostId = remaining.some((player) => player.userId === row.hostId)
        ? row.hostId
        : remaining[0].userId;
      const nextPvpTeams = row.pvpTeams ? {} : null;
      if (row.pvpTeams) {
        await tx
          .update(lobbyPlayer)
          .set({ ready: false })
          .where(eq(lobbyPlayer.lobbyId, other.id));
      }
      await tx
        .update(lobby)
        .set({
          hostId: nextHostId,
          pvpTeams: nextPvpTeams,
          version: row.version + 1,
          updatedAt: sql`clock_timestamp()`,
        })
        .where(eq(lobby.id, other.id));
    });
  }
}

export async function roomDetails(
  userId: string,
  key: { code: string } | { id: string },
) {
  const byCode = "code" in key;
  const where = byCode
    ? eq(lobby.code, roomCode(key.code))
    : eq(lobby.id, key.id);
  const read = () =>
    db.transaction(
      async (tx) => {
        const { room, nowMs } = await readRoom(tx, where);
        const needsPrune =
          room.status === "open" &&
          (room.playerIds.length === 0 ||
            room.playerIds.some(
              (id) => !isLobbyOnline(room.lastSeenAt?.[id], nowMs),
            ));
        if (needsPrune) return { needsPrune: true as const, id: room.id };
        if (room.playerIds.includes(userId)) {
          return {
            needsPrune: false as const,
            data: await view(tx, room, userId, nowMs),
          };
        }
        if (!byCode) missing();
        return {
          needsPrune: false as const,
          data: {
            code: room.code,
            name: room.name ?? `Sala ${room.code}`,
            protected: room.protected,
            status:
              room.status === "open" &&
              room.playerIds.length >= MAX_LOBBY_PLAYERS
                ? "full"
                : room.status,
            join: "POST /api/lobby/join",
          },
        };
      },
      { isolationLevel: "repeatable read", accessMode: "read only" },
    );
  const first = await read();
  if (!first.needsPrune) return first.data;
  const pruned = await pruneOpenLobby(first.id);
  if (pruned.deleted) missing();
  const second = await read();
  if (second.needsPrune) missing();
  return second.data;
}

export async function createLobby(
  userId: string,
  data: Record<string, unknown>,
) {
  const { name, password, difficulty } = roomOptions(data);
  await reserveAttempt(userId);
  const passwordHash = password ? await hashPassword(password) : null;
  const created = await db.transaction(async (tx) => {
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
          difficulty,
          name,
          passwordHash,
        })
        .onConflictDoNothing()
        .returning({ id: lobby.id });
      if (!row) continue;
      await tx.insert(lobbyPlayer).values({
        lobbyId: row.id,
        userId,
        lastSeenAt: sql`clock_timestamp()`,
      });
      const { room, nowMs } = await readRoom(tx, eq(lobby.id, row.id));
      return view(tx, room, userId, nowMs);
    }
    throw new LobbyError("Tente criar a sala novamente.", 503);
  });
  await leaveOtherOpenLobbies(userId, created.id);
  return created;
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
      member: sql<string | null>`case when ${lobby.status} <> 'open' or ${lobbyPlayer.lastSeenAt} > clock_timestamp() - (${LOBBY_PRESENCE_TTL_MS} * interval '1 millisecond') then ${lobbyPlayer.userId} else null end`,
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
  const entered = await db.transaction(async (tx) => {
    const initial = await readRoom(tx, eq(lobby.id, target.id), true);
    let { room, hash, nowMs } = initial;
    if (room.status === "open") {
      const pruned = await pruneRoomPlayersTx(tx, initial.row);
      if (pruned.deleted) missing();
      if (pruned.changed) {
        ({ room, hash, nowMs } = await readRoom(tx, eq(lobby.id, target.id)));
      }
    }
    if (room.playerIds.includes(userId)) {
      if (room.status === "open") {
        await tx
          .update(lobbyPlayer)
          .set({ lastSeenAt: sql`clock_timestamp()` })
          .where(
            and(
              eq(lobbyPlayer.lobbyId, room.id),
              eq(lobbyPlayer.userId, userId),
            ),
          );
        room.lastSeenAt = { ...room.lastSeenAt, [userId]: nowMs };
      }
      return {
        view: await view(tx, room, userId, nowMs),
        shouldLeaveOthers: room.status === "open",
      };
    }
    if (room.status === "closed") throw new LobbyError("Sala encerrada.", 409);
    const joined = joinLobby(room, userId);
    if (!joined.ok) throw new LobbyError(joined.error, 409);
    if (hash !== null && (!verified || hash !== target.hash))
      throw new LobbyError("Informe a senha da sala.", 403);
    await tx.insert(lobbyPlayer).values({
      lobbyId: room.id,
      userId,
      joinedAt: sql`clock_timestamp()`,
      lastSeenAt: sql`clock_timestamp()`,
    });
    room.lastSeenAt = { ...room.lastSeenAt, [userId]: nowMs };
    if (room.pvpTeams) {
      room.pvpTeams = {};
      room.readyIds = [];
      await tx
        .update(lobbyPlayer)
        .set({ ready: false })
        .where(eq(lobbyPlayer.lobbyId, room.id));
    }
    await persist(tx, room);
    return {
      view: await view(tx, room, userId, nowMs),
      shouldLeaveOthers: true,
    };
  });
  if (entered.shouldLeaveOthers) {
    await leaveOtherOpenLobbies(userId, target.id);
  }
  return entered.view;
}

export async function heartbeatRoom(
  userId: string,
  id: string,
  active = true,
) {
  return db.transaction(async (tx) => {
    const initial = await readRoom(tx, eq(lobby.id, id), true);
    let { row, room, nowMs } = initial;
    if (!room.playerIds.includes(userId)) missing();
    if (room.status === "closed") return view(tx, room, userId, nowMs);
    if (room.status === "running") {
      if (!active) {
        await tx
          .update(lobbyPlayer)
          .set({ lastSeenAt: null })
          .where(
            and(eq(lobbyPlayer.lobbyId, id), eq(lobbyPlayer.userId, userId)),
          );
        if (room.lastSeenAt) delete room.lastSeenAt[userId];
        return view(tx, room, userId, nowMs);
      }
      const last = room.lastSeenAt?.[userId];
      if (last === undefined || nowMs - last >= LOBBY_HEARTBEAT_MS / 2) {
        await tx
          .update(lobbyPlayer)
          .set({ lastSeenAt: sql`clock_timestamp()` })
          .where(
            and(eq(lobbyPlayer.lobbyId, id), eq(lobbyPlayer.userId, userId)),
          );
        room.lastSeenAt = { ...room.lastSeenAt, [userId]: nowMs };
      }
      return view(tx, room, userId, nowMs);
    }
    if (!active) return view(tx, room, userId, nowMs);
    const last = room.lastSeenAt?.[userId];
    if (last === undefined || nowMs - last >= LOBBY_HEARTBEAT_MS / 2) {
      const stale = !isLobbyOnline(last, nowMs);
      await tx
        .update(lobbyPlayer)
        .set({
          lastSeenAt: sql`clock_timestamp()`,
          ...(stale ? { ready: false } : {}),
        })
        .where(and(eq(lobbyPlayer.lobbyId, id), eq(lobbyPlayer.userId, userId)));
      if (stale && room.readyIds.includes(userId)) {
        room.readyIds = room.readyIds.filter((playerId) => playerId !== userId);
        await persist(tx, room);
        row = { ...row, version: room.version };
      }
      room.lastSeenAt = { ...room.lastSeenAt, [userId]: nowMs };
    }
    const pruned = await pruneRoomPlayersTx(tx, row);
    if (pruned.deleted) missing();
    if (pruned.changed) {
      ({ room, nowMs } = await readRoom(tx, eq(lobby.id, id)));
    }
    return view(tx, room, userId, nowMs);
  });
}

export async function deleteRoom(
  userId: string,
  key: { code: string } | { id: string },
): Promise<{ deleted: true; code: string }> {
  const byCode = "code" in key;
  const where = byCode
    ? eq(lobby.code, roomCode(key.code))
    : eq(lobby.id, key.id);
  return db.transaction(async (tx) => {
    const [row] = await tx.select().from(lobby).where(where).for("update");
    if (!row) missing();
    if (row.hostId !== userId) {
      if (!byCode) {
        const [member] = await tx
          .select({ userId: lobbyPlayer.userId })
          .from(lobbyPlayer)
          .where(
            and(
              eq(lobbyPlayer.lobbyId, row.id),
              eq(lobbyPlayer.userId, userId),
            ),
          );
        if (!member) missing();
      }
      throw new LobbyError(
        "Apenas quem criou a sala pode excluí-la.",
        403,
      );
    }
    if (row.arenaId) {
      await tx.delete(arenaTable).where(eq(arenaTable.id, row.arenaId));
    }
    await tx.delete(arenaTable).where(eq(arenaTable.lobbyId, row.id));
    await tx.delete(lobby).where(eq(lobby.id, row.id));
    return { deleted: true, code: row.code };
  });
}

async function start(tx: Tx, room: LobbyRecord, userId: string, nowMs: number) {
  check(canStartLobby(room, userId));
  if (room.playerIds.some((id) => !isLobbyOnline(room.lastSeenAt?.[id], nowMs)))
    throw new LobbyError(
      "Todos os inscritos precisam estar online para começar.",
      409,
    );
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
    throw new LobbyError(
      "Divida a sala em dois times de 1, 2 ou 3 jogadores.",
    );
  const { combat, title } = room.pvpTeams
    ? {
        combat: startPvpCombat(builds, room.pvpTeams, seed),
        title: "PvP · Azul × Vermelho",
      }
    : startArenaCombat({
        builds,
        stage: 1,
        seed,
        difficulty: room.difficulty,
      });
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
  room.startsAt = nowMs + LOBBY_COUNTDOWN_MS;
}

export type RoomAction =
  | "character"
  | "ready"
  | "leave"
  | "close"
  | "start"
  | "pvp"
  | "rematch";

export async function changeRoom(
  userId: string,
  id: string,
  action: RoomAction,
  characterId?: unknown,
) {
  return db.transaction(async (tx) => {
    const initial = await readRoom(tx, eq(lobby.id, id), true);
    let { row, room, nowMs } = initial;
    if (!room.playerIds.includes(userId)) missing();
    if (
      room.status === "open" &&
      action !== "leave" &&
      action !== "close" &&
      action !== "ready"
    ) {
      await tx
        .update(lobbyPlayer)
        .set({ lastSeenAt: sql`clock_timestamp()` })
        .where(
          and(eq(lobbyPlayer.lobbyId, id), eq(lobbyPlayer.userId, userId)),
        );
      room.lastSeenAt = { ...room.lastSeenAt, [userId]: nowMs };
      const pruned = await pruneRoomPlayersTx(tx, row);
      if (pruned.deleted) missing();
      if (pruned.changed) {
        ({ row, room, nowMs } = await readRoom(tx, eq(lobby.id, id)));
        if (!room.playerIds.includes(userId)) missing();
      }
    }
    if (
      (action === "start" ||
        action === "close" ||
        action === "pvp" ||
        action === "rematch") &&
      room.hostId !== userId
    )
      throw new LobbyError("Apenas o anfitrião pode fazer isso.", 403);
    const player = and(
      eq(lobbyPlayer.lobbyId, id),
      eq(lobbyPlayer.userId, userId),
    );
    async function resetReady() {
      room.readyIds = [];
      await tx
        .update(lobbyPlayer)
        .set({ ready: false })
        .where(eq(lobbyPlayer.lobbyId, id));
    }
    switch (action) {
      case "pvp": {
        if (room.status !== "open")
          throw new LobbyError("O jogo já começou.", 409);
        if (characterId === "off") room.pvpTeams = undefined;
        else if (characterId === "on") room.pvpTeams = {};
        else if (characterId === "random" || characterId === "balanced") {
          if (!room.pvpTeams || ![2, 4, 6].includes(room.playerIds.length))
            throw new LobbyError("PvP requer 2, 4 ou 6 jogadores.");
          const ids = Object.values(room.characterIds);
          const rows = ids.length
            ? await tx.select().from(character).where(inArray(character.id, ids))
            : [];
          const players = room.playerIds.map((playerId) => ({
            id: playerId,
            level:
              rows.find(
                (r) =>
                  r.ownerId === playerId &&
                  r.id === room.characterIds[playerId] &&
                  !r.deletedAt,
              )?.build.level ?? 0,
          }));
          if (characterId === "balanced" && players.some((p) => !p.level))
            throw new LobbyError(
              "Cada jogador precisa escolher seu herói antes de equilibrar.",
            );
          room.pvpTeams = shuffleTeams(players, characterId === "balanced");
        } else if (
          room.pvpTeams &&
          typeof characterId === "object" &&
          characterId !== null
        ) {
          const { playerId, side } = characterId as {
            playerId?: string;
            side?: string;
          };
          if (
            !playerId ||
            !room.playerIds.includes(playerId) ||
            (side !== "azul" && side !== "vermelho")
          )
            throw new LobbyError("Time inválido.");
          room.pvpTeams = { ...room.pvpTeams, [playerId]: side } satisfies PvpTeams;
        } else throw new LobbyError("Configuração PvP inválida.");
        await resetReady();
        break;
      }
      case "rematch": {
        if (!room.pvpTeams || room.status !== "running" || !room.arenaId)
          throw new LobbyError("Sem partida PvP para revanche.");
        const [finished] = await tx
          .select()
          .from(arenaTable)
          .where(eq(arenaTable.id, room.arenaId));
        if (finished?.mode !== "pvp" || finished.status === "active")
          throw new LobbyError("A partida ainda está em andamento.", 409);
        room.status = "open";
        room.arenaId = undefined;
        room.startsAt = undefined;
        room.readyIds = [];
        await tx
          .update(lobbyPlayer)
          .set({ ready: false, lastSeenAt: sql`clock_timestamp()` })
          .where(eq(lobbyPlayer.lobbyId, id));
        room.lastSeenAt = Object.fromEntries(
          room.playerIds.map((playerId) => [playerId, nowMs]),
        );
        break;
      }
      case "leave": {
        check(leaveLobby(room, userId));
        await tx.delete(lobbyPlayer).where(player);
        await tx
          .delete(lobbyPlayer)
          .where(and(eq(lobbyPlayer.lobbyId, id), expiredPlayerSql()));
        const remaining = await tx
          .select()
          .from(lobbyPlayer)
          .where(eq(lobbyPlayer.lobbyId, id))
          .orderBy(lobbyPlayer.joinedAt, lobbyPlayer.userId);
        if (remaining.length === 0) {
          await tx.delete(lobby).where(eq(lobby.id, id));
          return { left: true };
        }
        room.playerIds = remaining.map((p) => p.userId);
        room.hostId = remaining.some((p) => p.userId === room.hostId)
          ? room.hostId
          : remaining[0].userId;
        room.status = "open";
        if (room.pvpTeams) {
          room.pvpTeams = {};
          await resetReady();
        }
        break;
      }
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
      case "ready": {
        if (!isLobbyOnline(room.lastSeenAt?.[userId], nowMs))
          throw new LobbyError(
            "Aguarde reconectar à sala antes de marcar pronto.",
            409,
          );
        const pruned = await pruneRoomPlayersTx(tx, row);
        if (pruned.deleted) missing();
        if (pruned.changed) {
          ({ row, room, nowMs } = await readRoom(tx, eq(lobby.id, id)));
          if (!room.playerIds.includes(userId)) missing();
        }
        check(toggleReady(room, userId));
        await tx
          .update(lobbyPlayer)
          .set({
            ready: room.readyIds.includes(userId),
            lastSeenAt: sql`clock_timestamp()`,
          })
          .where(player);
        room.lastSeenAt = { ...room.lastSeenAt, [userId]: nowMs };
        break;
      }
      case "close": {
        if (room.status === "running")
          throw new LobbyError("A arena já começou.", 409);
        if (room.status === "closed") return view(tx, room, userId, nowMs);
        room.status = "closed";
        const hasOtherOnline = room.playerIds.some(
          (pid) =>
            pid !== userId && isLobbyOnline(room.lastSeenAt?.[pid], nowMs),
        );
        if (!hasOtherOnline) {
          room.version++;
          const closedView = await view(tx, room, userId, nowMs);
          await tx.delete(lobby).where(eq(lobby.id, id));
          return closedView;
        }
        break;
      }
      case "start":
        if (room.status === "running" && room.arenaId)
          return view(tx, room, userId, nowMs);
        await start(tx, room, userId, nowMs);
        break;
    }
    await persist(tx, room);
    return action === "leave" ? { left: true } : view(tx, room, userId, nowMs);
  });
}

export async function closeStaleLobbies(maxAgeMs = 24 * 60 * 60 * 1000) {
  const { deleted } = await pruneOpenLobbies();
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
  return deleted + closed.length;
}
