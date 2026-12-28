import { shuffleTeams, startPvpCombat, validTeams, type PvpTeams } from "@/lib/game/pvp";
import {
  isLobbyOnline,
  LOBBY_HEARTBEAT_MS,
  LOBBY_PRESENCE_TTL_MS,
} from "./lobby-presence";
import { and, eq, inArray, isNull, lt, ne, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  arena as arenaTable,
  character,
  gmCampaign,
  gmHero,
  gmMember,
  lobby,
  lobbyAttempt,
  lobbyPlayer,
  user,
} from "@/lib/db/schema";
import {
  deriveLobbyProgressionPolicy,
  parsePlayableHeroRef,
  type PlayableHeroRef,
} from "@/lib/game/arena-sandbox";
import { startArenaCombat } from "@/lib/game/arena-session";
import { createSandboxMajorCloakContext } from "./arena-sandbox/major-cloak";
import { formatClassSummaryPt } from "@/lib/game/multiclass";
import type { CharacterBuild } from "@/lib/rules/types";
import {
  isArenaCampaignSandboxAllowedForUser,
  isArenaCampaignSandboxEnabled,
} from "./arena-sandbox/flag";
import {
  resolvePlayableHero,
  type ResolvedPlayableHero,
} from "./arena-sandbox/resolver";
import {
  buildSandboxCompanionSnapshot,
  buildSandboxSnapshot,
  sanitizeCompanionForArena,
} from "./arena-sandbox/snapshot";
import { validateArenaCompanionRoster } from "./companions/store";
import type { AnimalCompanionRecord } from "@/lib/rules/companions";
import { logArenaSandboxEvent } from "./arena-sandbox/telemetry";
import { lockEconomyTargetsTx, type EconomyLockTarget } from "./economy-locks";
import {
  createArena,
  type CreateArenaParticipantInput,
} from "./arenas";
import { newCode, newId } from "./ids";
import {
  hashPassword,
  LobbyError,
  matchesPassword,
  roomCode,
  roomOptions,
  roomPassword,
} from "./lobby-input";
import { reserveAttempt } from "./lobby-attempts";
import {
  assignHero,
  canStartLobby,
  joinLobby,
  leaveLobby,
  LOBBY_COUNTDOWN_MS,
  MAX_LOBBY_PLAYERS,
  selectedHeroRef,
  toggleReady,
  type LobbyRuleResult,
} from "./lobby-rules";
import {
  lobbyView,
  type LobbyPlayerCharacterView,
  type LobbyView,
} from "./lobby-view";
import type { LobbyRecord } from "./models";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

function playerRowToHeroRef(
  player: typeof lobbyPlayer.$inferSelect,
): PlayableHeroRef | undefined {
  if (
    player.heroSourceKind === "campaign-hero" &&
    player.gmCampaignId &&
    player.gmHeroId
  ) {
    return {
      kind: "campaign-hero",
      campaignId: player.gmCampaignId,
      heroId: player.gmHeroId,
    };
  }
  if (player.characterId) {
    return { kind: "account-character", characterId: player.characterId };
  }
  return undefined;
}

function toRecord(
  row: typeof lobby.$inferSelect,
  players: (typeof lobbyPlayer.$inferSelect)[],
): LobbyRecord {
  const ordered = [...players].sort(
    (a, b) => a.joinedAt.getTime() - b.joinedAt.getTime(),
  );
  const characterIds: Record<string, string> = {};
  const heroRefs: Record<string, PlayableHeroRef> = {};
  const heroRevisions: Record<string, string> = {};
  const readyIds: string[] = [];
  for (const player of ordered) {
    const ref = playerRowToHeroRef(player);
    if (ref) {
      heroRefs[player.userId] = ref;
      if (ref.kind === "account-character") {
        characterIds[player.userId] = ref.characterId;
      }
    }
    if (player.heroSourceRevision) {
      heroRevisions[player.userId] = player.heroSourceRevision;
    }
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
    heroRefs,
    heroRevisions,
    lastSeenAt: Object.fromEntries(
      ordered.flatMap((player) =>
        player.lastSeenAt
          ? [[player.userId, player.lastSeenAt.getTime()]]
          : [],
      ),
    ),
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
  compositionNotice?: string,
): Promise<LobbyView> {
  const users =
    record.playerIds.length === 0
      ? []
      : await tx
          .select({ id: user.id, name: user.name, email: user.email })
          .from(user)
          .where(inArray(user.id, record.playerIds));

  const accountIds: string[] = [];
  const campaignHeroIds: string[] = [];
  for (const playerId of record.playerIds) {
    const ref = selectedHeroRef(record, playerId);
    if (ref?.kind === "account-character") accountIds.push(ref.characterId);
    else if (ref?.kind === "campaign-hero") campaignHeroIds.push(ref.heroId);
  }

  const builds: CharacterBuild[] =
    accountIds.length === 0
      ? []
      : (
          await tx
            .select()
            .from(character)
            .where(inArray(character.id, accountIds))
        ).map((row) => ({ ...row.build, id: row.id, ownerId: row.ownerId }));

  const campaignRows =
    campaignHeroIds.length === 0
      ? []
      : await tx
          .select({
            heroId: gmHero.id,
            campaignId: gmHero.campaignId,
            ownerId: gmHero.ownerId,
            name: gmHero.name,
            classId: gmHero.classId,
            level: gmHero.level,
            build: gmHero.build,
            campaignTitle: gmCampaign.title,
            campaignStatus: gmCampaign.status,
            memberStatus: gmMember.status,
          })
          .from(gmHero)
          .innerJoin(gmCampaign, eq(gmCampaign.id, gmHero.campaignId))
          .innerJoin(
            gmMember,
            and(
              eq(gmMember.campaignId, gmHero.campaignId),
              eq(gmMember.userId, gmHero.ownerId),
            ),
          )
          .where(
            and(
              inArray(gmHero.id, campaignHeroIds),
              eq(gmHero.status, "active"),
              isNull(gmHero.archivedAt),
            ),
          );

  const playerHeroes: Record<string, LobbyPlayerCharacterView> = {};
  for (const playerId of record.playerIds) {
    const ref = selectedHeroRef(record, playerId);
    if (!ref) continue;
    if (ref.kind === "account-character") {
      const found = builds.find((b) => b.id === ref.characterId);
      if (found) {
        playerHeroes[playerId] = {
          name: found.name,
          classId: found.classId,
          classesSummary: formatClassSummaryPt(found),
          level: found.level,
          sourceKind: "account-character",
        };
      }
    } else {
      const found = campaignRows.find(
        (r) =>
          r.heroId === ref.heroId &&
          r.campaignId === ref.campaignId &&
          r.ownerId === playerId &&
          r.campaignStatus === "active" &&
          r.memberStatus === "active",
      );
      if (found) {
        playerHeroes[playerId] = {
          name: found.name,
          classId: found.classId,
          classesSummary: formatClassSummaryPt({
            ...found.build,
            classId: found.classId,
            level: found.level,
          }),
          level: found.level,
          sourceKind: "campaign-hero",
          campaignTitle: found.campaignTitle,
        };
      }
    }
  }

  const viewerUser = users.find((u) => u.id === you);

  return lobbyView(
    record,
    {
      users,
      characters: builds,
      playerHeroes,
      sandboxEnabled: isArenaCampaignSandboxAllowedForUser(
        you,
        viewerUser?.email,
      ),
      compositionNotice,
    },
    you,
    nowMs,
  );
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
  const beforePlayers = await tx
    .select()
    .from(lobbyPlayer)
    .where(eq(lobbyPlayer.lobbyId, row.id));
  const policyBefore = deriveLobbyProgressionPolicy(
    beforePlayers.map(playerRowToHeroRef),
  );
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
  const policyAfter = deriveLobbyProgressionPolicy(
    remaining.map(playerRowToHeroRef),
  );
  const nextHostId = remaining.some((player) => player.userId === row.hostId)
    ? row.hostId
    : remaining[0].userId;
  const nextPvpTeams = row.pvpTeams ? {} : null;
  if (row.pvpTeams || policyBefore !== policyAfter) {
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
      const beforePlayers = await tx
        .select()
        .from(lobbyPlayer)
        .where(eq(lobbyPlayer.lobbyId, other.id));
      const policyBefore = deriveLobbyProgressionPolicy(
        beforePlayers.map(playerRowToHeroRef),
      );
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
      const policyAfter = deriveLobbyProgressionPolicy(
        remaining.map(playerRowToHeroRef),
      );
      const nextHostId = remaining.some((player) => player.userId === row.hostId)
        ? row.hostId
        : remaining[0].userId;
      const nextPvpTeams = row.pvpTeams ? {} : null;
      if (row.pvpTeams || policyBefore !== policyAfter) {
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

async function start(
  tx: Tx,
  room: LobbyRecord,
  userId: string,
  nowMs: number,
): Promise<{ drifted: true } | { drifted: false }> {
  check(canStartLobby(room, userId));
  if (room.playerIds.some((id) => !isLobbyOnline(room.lastSeenAt?.[id], nowMs)))
    throw new LobbyError(
      "Todos os inscritos precisam estar online para começar.",
      409,
    );

  // Coordena transacionalmente o início da Arena com compras/equipamento concorrentes (Tier 2).
  const startLockTargets: EconomyLockTarget[] = [];
  for (const ownerId of room.playerIds) {
    const ref = selectedHeroRef(room, ownerId);
    if (!ref) continue;
    if (ref.kind === "account-character") {
      startLockTargets.push({ kind: "global", characterId: ref.characterId });
    } else {
      startLockTargets.push({ kind: "gm_campaign", campaignId: ref.campaignId });
    }
  }
  await lockEconomyTargetsTx(tx, startLockTargets);

  const resolvedEntries: { ownerId: string; resolved: ResolvedPlayableHero }[] = [];
  for (const ownerId of room.playerIds) {
    const ref = selectedHeroRef(room, ownerId);
    if (!ref) {
      throw new LobbyError("Cada jogador precisa de um personagem válido.");
    }
    const result = await resolvePlayableHero(tx, ownerId, ref, {
      lockShare: true,
      surface: "lobby_start",
    });
    if (!result.ok) {
      throw new LobbyError(
        result.reason === "sandbox_flag_disabled"
          ? result.error
          : "Um dos personagens selecionados não está mais disponível. Revise a sala.",
        result.status === 403 ? 403 : 409,
      );
    }
    resolvedEntries.push({ ownerId, resolved: result.hero });
  }

  const progressionPolicy = deriveLobbyProgressionPolicy(
    resolvedEntries.map((entry) => entry.resolved.ref),
  );
  if (progressionPolicy === "sandbox" && !isArenaCampaignSandboxEnabled()) {
    logArenaSandboxEvent({
      event: "flag_blocked",
      surface: "lobby_start",
      lobbyId: room.id,
    });
    throw new LobbyError(
      "Personagens de campanha na Arena estão desativados no momento.",
      403,
    );
  }

  // Detecta mudança na ficha oficial entre a confirmação de "pronto" e o "start".
  let revisionDrifted = false;
  for (const { ownerId, resolved } of resolvedEntries) {
    const recordedRevision = room.heroRevisions?.[ownerId];
    if (recordedRevision && recordedRevision !== resolved.sourceRevision) {
      revisionDrifted = true;
      await tx
        .update(lobbyPlayer)
        .set({ heroSourceRevision: resolved.sourceRevision, ready: false })
        .where(
          and(eq(lobbyPlayer.lobbyId, room.id), eq(lobbyPlayer.userId, ownerId)),
        );
      if (room.heroRevisions) room.heroRevisions[ownerId] = resolved.sourceRevision;
    }
  }
  if (revisionDrifted) {
    room.readyIds = [];
    await tx
      .update(lobbyPlayer)
      .set({ ready: false })
      .where(eq(lobbyPlayer.lobbyId, room.id));
    await persist(tx, room);
    return { drifted: true };
  }

  const companions: AnimalCompanionRecord[] = [];
  const participants: CreateArenaParticipantInput[] = resolvedEntries.map(
    ({ ownerId, resolved }) => {
      if (progressionPolicy === "sandbox") {
        const snapshot = buildSandboxSnapshot({
          sourceBuild: resolved.build,
          ownerId,
          ownerName: resolved.build.ownerName,
        });
        if (resolved.activeCompanion) {
          const compSnap = buildSandboxCompanionSnapshot({
            sourceCompanion: resolved.activeCompanion,
            sandboxOwnerId: snapshot.id,
            ownerId,
            ownerBuild: snapshot,
          });
          companions.push(compSnap.companion);
        }
        return {
          userId: ownerId,
          instanceId: snapshot.id,
          sourceKind: resolved.ref.kind,
          // FK legada fica NULL em sandbox: nenhum escritor legado casa a linha com `character`.
          characterId: null,
          sourceCharacterId:
            resolved.ref.kind === "account-character"
              ? resolved.ref.characterId
              : null,
          sourceCampaignId:
            resolved.ref.kind === "campaign-hero"
              ? resolved.ref.campaignId
              : null,
          sourceGmHeroId:
            resolved.ref.kind === "campaign-hero" ? resolved.ref.heroId : null,
          sourceRevision: resolved.sourceRevision,
          buildSnapshot: snapshot,
        };
      }
      const accountRef = resolved.ref as {
        kind: "account-character";
        characterId: string;
      };
      const build: CharacterBuild = {
        ...resolved.build,
        id: accountRef.characterId,
        ownerId,
      };
      if (resolved.activeCompanion) {
        companions.push(
          sanitizeCompanionForArena(
            resolved.activeCompanion,
            build.id,
            ownerId,
            build,
          ),
        );
      }
      return {
        userId: ownerId,
        instanceId: build.id,
        sourceKind: "account-character",
        characterId: accountRef.characterId,
        sourceCharacterId: accountRef.characterId,
        sourceCampaignId: null,
        sourceGmHeroId: null,
        sourceRevision: resolved.sourceRevision,
        buildSnapshot: build,
      };
    },
  );

  const builds = participants.map((p) => p.buildSnapshot);
  const rosterCheck = validateArenaCompanionRoster({
    playerHeroIds: builds.map((b) => b.id),
    companions,
  });
  if (!rosterCheck.ok) {
    throw new LobbyError(rosterCheck.errorPt, 409);
  }

  const seed = Date.now() % 100000;
  if (room.pvpTeams && !validTeams(room.playerIds, room.pvpTeams))
    throw new LobbyError(
      "Divida a sala em dois times de 1, 2 ou 3 jogadores.",
    );
  const mode: "pvp" | "multiplayer" = room.pvpTeams ? "pvp" : "multiplayer";
  const interactiveRollConfig = {
    enabled: true as const,
    defaultTimeoutMs: 10_000,
    nowMs,
    availableAtMs: nowMs + LOBBY_COUNTDOWN_MS,
  };
  const arenaId = newId("arena");
  const { combat, title } = room.pvpTeams
    ? {
        combat: startPvpCombat(builds, room.pvpTeams, seed, companions, interactiveRollConfig),
        title: "PvP · Azul × Vermelho",
      }
    : startArenaCombat({
        builds,
        companions,
        stage: 1,
        seed,
        difficulty: room.difficulty,
        interactiveRolls: interactiveRollConfig,
        dragonshapePersistence: {
          context: progressionPolicy === "sandbox" ? "arena-sandbox" : "arena-persistent",
          persistsInstanceDailyLedger: true,
          hasAuthoritativeGameClock: true,
          hasAuthoritativeRestEpoch: true,
          enforcesRevisionCas: progressionPolicy !== "sandbox",
          writesGlobalEconomy: false,
          isIsolatedSandbox: progressionPolicy === "sandbox",
        },
        dragonshapeClock: { restEpoch: 1, day: 1, elapsedSeconds: 0 },
        ...(progressionPolicy === "sandbox"
          ? { roundItemContext: createSandboxMajorCloakContext(arenaId, builds) }
          : {}),
      });

  const createdArena = await createArena(
    {
      id: arenaId,
      lobbyId: room.id,
      mode,
      progressionPolicy,
      stage: 1,
      seed,
      title,
      combat,
      builds,
      participants,
    },
    tx,
  );

  logArenaSandboxEvent({
    event: "policy_decided",
    lobbyId: room.id,
    arenaId: createdArena.id,
    mode,
    policy: progressionPolicy,
    campaignHeroCount: participants.filter((p) => p.sourceKind === "campaign-hero")
      .length,
    accountHeroCount: participants.filter(
      (p) => p.sourceKind === "account-character",
    ).length,
  });

  room.status = "running";
  room.arenaId = createdArena.id;
  room.startsAt = nowMs + LOBBY_COUNTDOWN_MS;
  return { drifted: false };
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
  payload?: unknown,
) {
  const outcome = await db.transaction(async (tx) => {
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

    let compositionNotice: string | undefined;

    switch (action) {
      case "pvp": {
        if (room.status !== "open")
          throw new LobbyError("O jogo já começou.", 409);
        if (payload === "off") room.pvpTeams = undefined;
        else if (payload === "on") room.pvpTeams = {};
        else if (payload === "random" || payload === "balanced") {
          if (!room.pvpTeams || ![2, 4, 6].includes(room.playerIds.length))
            throw new LobbyError("PvP requer 2, 4 ou 6 jogadores.");
          const players: { id: string; level: number }[] = [];
          for (const playerId of room.playerIds) {
            const ref = selectedHeroRef(room, playerId);
            if (!ref) {
              players.push({ id: playerId, level: 0 });
              continue;
            }
            const resolved = await resolvePlayableHero(tx, playerId, ref, {
              surface: "lobby_pvp_balance",
            });
            players.push({
              id: playerId,
              // Companheiro ativo conta conservadoramente no balanceamento sem ocupar slot de jogador.
              level: resolved.ok
                ? resolved.hero.build.level + (resolved.hero.activeCompanion ? 1 : 0)
                : 0,
            });
          }
          if (payload === "balanced" && players.some((p) => !p.level))
            throw new LobbyError(
              "Cada jogador precisa escolher seu herói antes de equilibrar.",
            );
          room.pvpTeams = shuffleTeams(players, payload === "balanced");
        } else if (
          room.pvpTeams &&
          typeof payload === "object" &&
          payload !== null
        ) {
          const { playerId, side } = payload as {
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

        let anyChanged = false;
        let anyInvalidated = false;
        for (const playerId of room.playerIds) {
          const ref = selectedHeroRef(room, playerId);
          if (!ref) continue;
          const resolved = await resolvePlayableHero(tx, playerId, ref, {
            surface: "lobby_rematch",
          });
          if (!resolved.ok) {
            anyInvalidated = true;
            await tx
              .update(lobbyPlayer)
              .set({
                characterId: null,
                heroSourceKind: null,
                gmCampaignId: null,
                gmHeroId: null,
                heroSourceRevision: null,
                ready: false,
              })
              .where(
                and(
                  eq(lobbyPlayer.lobbyId, id),
                  eq(lobbyPlayer.userId, playerId),
                ),
              );
            delete room.characterIds[playerId];
            delete room.heroRefs?.[playerId];
            delete room.heroRevisions?.[playerId];
            continue;
          }
          if (
            room.heroRevisions?.[playerId] &&
            room.heroRevisions[playerId] !== resolved.hero.sourceRevision
          ) {
            anyChanged = true;
          }
          await tx
            .update(lobbyPlayer)
            .set({ heroSourceRevision: resolved.hero.sourceRevision })
            .where(
              and(
                eq(lobbyPlayer.lobbyId, id),
                eq(lobbyPlayer.userId, playerId),
              ),
            );
          if (room.heroRevisions) {
            room.heroRevisions[playerId] = resolved.hero.sourceRevision;
          }
        }
        if (anyInvalidated) {
          compositionNotice =
            "Um ou mais personagens não estão mais disponíveis e foram removidos da seleção. Escolha novamente antes da revanche.";
        } else if (anyChanged) {
          compositionNotice =
            "A ficha oficial de um ou mais personagens foi atualizada desde a última partida. A revanche iniciará com uma nova cópia atualizada.";
        }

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
        const policyBefore = deriveLobbyProgressionPolicy(
          room.playerIds.map((pid) => selectedHeroRef(room, pid)),
        );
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
          return { result: { left: true as const } };
        }
        room.playerIds = remaining.map((p) => p.userId);
        room.hostId = remaining.some((p) => p.userId === room.hostId)
          ? room.hostId
          : remaining[0].userId;
        room.status = "open";
        const policyAfter = deriveLobbyProgressionPolicy(
          remaining.map(playerRowToHeroRef),
        );
        if (room.pvpTeams) {
          room.pvpTeams = {};
          await resetReady();
        } else if (policyBefore !== policyAfter) {
          await resetReady();
        }
        break;
      }
      case "character": {
        const parsed = parsePlayableHeroRef(payload);
        if (!parsed.ok) throw new LobbyError(parsed.error, 400);
        const resolved = await resolvePlayableHero(tx, userId, parsed.ref, {
          lockShare: true,
          surface: "lobby_select_hero",
        });
        if (!resolved.ok) {
          throw new LobbyError(resolved.error, resolved.status);
        }
        const policyBefore = deriveLobbyProgressionPolicy(
          room.playerIds.map((pid) => selectedHeroRef(room, pid)),
        );
        check(assignHero(room, userId, parsed.ref));
        room.heroRevisions = {
          ...room.heroRevisions,
          [userId]: resolved.hero.sourceRevision,
        };
        const policyAfter = deriveLobbyProgressionPolicy(
          room.playerIds.map((pid) => selectedHeroRef(room, pid)),
        );

        await tx
          .update(lobbyPlayer)
          .set({
            heroSourceKind: parsed.ref.kind,
            characterId:
              parsed.ref.kind === "account-character"
                ? parsed.ref.characterId
                : null,
            gmCampaignId:
              parsed.ref.kind === "campaign-hero"
                ? parsed.ref.campaignId
                : null,
            gmHeroId:
              parsed.ref.kind === "campaign-hero" ? parsed.ref.heroId : null,
            heroSourceRevision: resolved.hero.sourceRevision,
            ready: false,
          })
          .where(player);

        if (room.pvpTeams || policyBefore !== policyAfter) {
          await resetReady();
        }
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
        const turningReady = !room.readyIds.includes(userId);
        let refreshedRevision: string | undefined;
        if (turningReady) {
          const ref = selectedHeroRef(room, userId);
          if (!ref) {
            throw new LobbyError(
              "Escolha um personagem antes de ficar pronto",
              400,
            );
          }
          const resolved = await resolvePlayableHero(tx, userId, ref, {
            lockShare: true,
            surface: "lobby_ready",
          });
          if (!resolved.ok) {
            throw new LobbyError(resolved.error, resolved.status);
          }
          refreshedRevision = resolved.hero.sourceRevision;
        }
        check(toggleReady(room, userId));
        await tx
          .update(lobbyPlayer)
          .set({
            ready: room.readyIds.includes(userId),
            ...(refreshedRevision ? { heroSourceRevision: refreshedRevision } : {}),
            lastSeenAt: sql`clock_timestamp()`,
          })
          .where(player);
        if (refreshedRevision && room.heroRevisions) {
          room.heroRevisions[userId] = refreshedRevision;
        }
        room.lastSeenAt = { ...room.lastSeenAt, [userId]: nowMs };
        break;
      }
      case "close": {
        if (room.status === "running")
          throw new LobbyError("A arena já começou.", 409);
        if (room.status === "closed") {
          return { result: await view(tx, room, userId, nowMs) };
        }
        room.status = "closed";
        const hasOtherOnline = room.playerIds.some(
          (pid) =>
            pid !== userId && isLobbyOnline(room.lastSeenAt?.[pid], nowMs),
        );
        if (!hasOtherOnline) {
          room.version++;
          const closedView = await view(tx, room, userId, nowMs);
          await tx.delete(lobby).where(eq(lobby.id, id));
          return { result: closedView };
        }
        break;
      }
      case "start": {
        if (room.status === "running" && room.arenaId) {
          return { result: await view(tx, room, userId, nowMs) };
        }
        const started = await start(tx, room, userId, nowMs);
        if (started.drifted) {
          return { drifted: true as const };
        }
        break;
      }
    }
    await persist(tx, room);
    return {
      result:
        action === "leave"
          ? { left: true as const }
          : await view(tx, room, userId, nowMs, compositionNotice),
    };
  });

  if ("drifted" in outcome && outcome.drifted) {
    throw new LobbyError(
      "A ficha oficial de um ou mais personagens mudou após a confirmação. Revise a sala e confirme pronto novamente.",
      409,
    );
  }
  return outcome.result;
}

/**
 * Cleanup idempotente de salas abertas expiradas e runs sandbox abandonados/encerrados
 * fora do período de retenção, preservando sessões ativas ou pausadas recentes.
 */
export async function cleanupExpiredSandboxArenas(
  maxAgeMs = 24 * 60 * 60 * 1000,
): Promise<number> {
  const cutoff = new Date(Date.now() - maxAgeMs);
  const removed = await db
    .delete(arenaTable)
    .where(
      and(
        eq(arenaTable.progressionPolicy, "sandbox"),
        lt(arenaTable.updatedAt, cutoff),
        or(
          ne(arenaTable.status, "active"),
          isNull(arenaTable.lobbyId),
          sql`exists (select 1 from lobby l where l.id = ${arenaTable.lobbyId} and l.status = 'closed')`,
        ),
      ),
    )
    .returning({ id: arenaTable.id });
  return removed.length;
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
  await cleanupExpiredSandboxArenas(maxAgeMs);
  await db
    .delete(lobbyAttempt)
    .where(lt(lobbyAttempt.windowStart, sql`now() - interval '1 day'`));
  return deleted + closed.length;
}
