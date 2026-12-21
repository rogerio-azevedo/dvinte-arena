import { and, eq, inArray, ne } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { character, lobby, lobbyPlayer, user } from "@/lib/db/schema";
import type { CharacterBuild } from "@/lib/rules/types";
import { newCode, newId } from "./ids";
import type { LobbyRecord } from "./models";
import { lobbyView, type LobbyView } from "./lobby-view";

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
    id: row.id,
    code: row.code,
    hostId: row.hostId,
    playerIds: ordered.map((player) => player.userId),
    characterIds,
    readyIds,
    status: row.status,
    arenaId: row.arenaId ?? undefined,
    startsAt: row.startsAt ? row.startsAt.getTime() : undefined,
    version: row.version,
  };
}

export async function loadLobby(id: string): Promise<LobbyRecord | null> {
  const [row] = await db.select().from(lobby).where(eq(lobby.id, id));
  if (!row) return null;
  const players = await db.select().from(lobbyPlayer).where(eq(lobbyPlayer.lobbyId, id));
  return toRecord(row, players);
}

export async function loadLobbyByCode(code: string): Promise<LobbyRecord | null> {
  const [row] = await db
    .select()
    .from(lobby)
    .where(and(eq(lobby.code, code.toUpperCase()), ne(lobby.status, "closed")));
  if (!row) return null;
  const players = await db.select().from(lobbyPlayer).where(eq(lobbyPlayer.lobbyId, row.id));
  return toRecord(row, players);
}

export async function createLobby(hostId: string): Promise<LobbyRecord> {
  const record: LobbyRecord = {
    id: newId("lobby"),
    code: newCode(),
    hostId,
    playerIds: [hostId],
    characterIds: {},
    readyIds: [],
    status: "open",
    version: 1,
  };
  await db.insert(lobby).values({
    id: record.id,
    code: record.code,
    hostId,
    status: "open",
    version: 1,
  });
  await db.insert(lobbyPlayer).values({
    lobbyId: record.id,
    userId: hostId,
    ready: false,
  });
  return record;
}

export async function saveLobby(record: LobbyRecord): Promise<LobbyRecord> {
  const nextVersion = record.version + 1;
  await db.transaction(async (tx) => {
    await tx
      .update(lobby)
      .set({
        hostId: record.hostId,
        status: record.status,
        arenaId: record.arenaId,
        startsAt: record.startsAt ? new Date(record.startsAt) : null,
        version: nextVersion,
        updatedAt: new Date(),
      })
      .where(eq(lobby.id, record.id));
    const existing = await tx
      .select()
      .from(lobbyPlayer)
      .where(eq(lobbyPlayer.lobbyId, record.id));
    const keep = new Set(record.playerIds);
    for (const player of existing) {
      if (!keep.has(player.userId)) {
        await tx
          .delete(lobbyPlayer)
          .where(
            and(eq(lobbyPlayer.lobbyId, record.id), eq(lobbyPlayer.userId, player.userId)),
          );
      }
    }
    for (const userId of record.playerIds) {
      const characterId = record.characterIds[userId] ?? null;
      const ready = record.readyIds.includes(userId);
      const current = existing.find((player) => player.userId === userId);
      if (current) {
        await tx
          .update(lobbyPlayer)
          .set({ characterId, ready })
          .where(
            and(eq(lobbyPlayer.lobbyId, record.id), eq(lobbyPlayer.userId, userId)),
          );
      } else {
        await tx.insert(lobbyPlayer).values({
          lobbyId: record.id,
          userId,
          characterId,
          ready,
        });
      }
    }
  });
  return { ...record, version: nextVersion };
}

export async function lobbyViewFor(
  record: LobbyRecord,
  you: string | null,
): Promise<LobbyView> {
  const users =
    record.playerIds.length === 0
      ? []
      : await db
          .select({ id: user.id, name: user.name })
          .from(user)
          .where(inArray(user.id, record.playerIds));
  const characterIds = Object.values(record.characterIds);
  const builds: CharacterBuild[] =
    characterIds.length === 0
      ? []
      : (
          await db
            .select()
            .from(character)
            .where(inArray(character.id, characterIds))
        ).map((row) => ({ ...row.build, id: row.id, ownerId: row.ownerId }));
  return lobbyView(record, { users, characters: builds }, you);
}

export async function lobbyVersion(id: string): Promise<number | null> {
  const [row] = await db
    .select({ version: lobby.version })
    .from(lobby)
    .where(eq(lobby.id, id));
  return row?.version ?? null;
}

export async function closeStaleLobbies(maxAgeMs = 24 * 60 * 60 * 1000): Promise<number> {
  const cutoff = new Date(Date.now() - maxAgeMs);
  const stale = await db.select({ id: lobby.id, updatedAt: lobby.updatedAt }).from(lobby);
  const ids = stale
    .filter((row) => row.updatedAt.getTime() < cutoff.getTime())
    .map((row) => row.id);
  if (ids.length === 0) return 0;
  const open = await db
    .select({ id: lobby.id })
    .from(lobby)
    .where(and(eq(lobby.status, "open"), inArray(lobby.id, ids)));
  for (const row of open) {
    await db
      .update(lobby)
      .set({ status: "closed", updatedAt: new Date() })
      .where(eq(lobby.id, row.id));
  }
  return open.length;
}
