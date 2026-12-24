import {
  DEFAULT_ARENA_DIFFICULTY,
  type ArenaDifficulty,
} from "@/lib/game/arena-difficulty";
import { isLobbyOnline } from "./lobby-presence";
import type { CharacterBuild } from "@/lib/rules/types";
import { MAX_LOBBY_PLAYERS, normalizeLobby } from "./lobby-rules";
import type { LobbyRecord } from "./models";

export interface LobbyPlayerView {
  id: string;
  name: string;
  isHost: boolean;
  ready: boolean;
  online: boolean;
  character?: { name: string; classId: string; level: number };
}

export interface LobbyView {
  pvpTeams?: LobbyRecord["pvpTeams"];
  id: string;
  code: string;
  name: string;
  difficulty: ArenaDifficulty;
  protected: boolean;
  version: number;
  observedAt: number;
  onlineCount: number;
  hostId: string;
  playerIds: string[];
  characterIds: Record<string, string>;
  readyIds: string[];
  status: LobbyRecord["status"];
  arenaId?: string;
  startsAt?: number;
  startsInMs?: number;
  maxPlayers: number;
  you: string | null;
  players: LobbyPlayerView[];
}

export function lobbyView(
  lobby: LobbyRecord,
  store: { users: { id: string; name: string }[]; characters: CharacterBuild[] },
  you: string | null,
  now = Date.now(),
): LobbyView {
  normalizeLobby(lobby);
  const ready = new Set(lobby.readyIds);
  const players = lobby.playerIds.map((id) => {
    const user = store.users.find((item) => item.id === id);
    const characterId = lobby.characterIds[id];
    const build = characterId
      ? store.characters.find((item) => item.id === characterId)
      : undefined;
    const online = lobby.status !== "closed" && isLobbyOnline(lobby.lastSeenAt?.[id], now);
    return {
      id,
      name: user?.name && !user.name.includes("@") ? user.name : "Aventureiro",
      isHost: lobby.hostId === id,
      ready: online && ready.has(id),
      online,
      character: build
        ? { name: build.name, classId: build.classId, level: build.level }
        : undefined,
    };
  });
  return {
    pvpTeams: lobby.pvpTeams,
    id: lobby.id,
    code: lobby.code,
    name: lobby.name ?? `Sala ${lobby.code}`,
    difficulty: lobby.difficulty ?? DEFAULT_ARENA_DIFFICULTY,
    protected: !!lobby.protected,
    version: lobby.version,
    observedAt: now,
    onlineCount: players.filter(p => p.online).length,
    hostId: lobby.hostId,
    playerIds: lobby.playerIds,
    characterIds: lobby.characterIds,
    readyIds: players.filter(p => p.ready).map(p => p.id),
    status: lobby.status,
    arenaId: lobby.arenaId,
    startsAt: lobby.startsAt,
    startsInMs: lobby.startsAt === undefined ? undefined : Math.max(0, lobby.startsAt - now),
    maxPlayers: MAX_LOBBY_PLAYERS,
    you,
    players,
  };
}
