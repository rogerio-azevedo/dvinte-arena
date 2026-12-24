import {
  DEFAULT_ARENA_DIFFICULTY,
  type ArenaDifficulty,
} from "@/lib/game/arena-difficulty";
import {
  deriveLobbyProgressionPolicy,
  isMixedSandboxComposition,
  type ArenaParticipantSourceKind,
  type ArenaProgressionPolicy,
  type PlayableHeroRef,
} from "@/lib/game/arena-sandbox";
import { isLobbyOnline } from "./lobby-presence";
import type { CharacterBuild } from "@/lib/rules/types";
import { MAX_LOBBY_PLAYERS, normalizeLobby, selectedHeroRef } from "./lobby-rules";
import type { LobbyRecord } from "./models";

export interface LobbyPlayerCharacterView {
  name: string;
  classId: string;
  classesSummary?: string;
  level: number;
  sourceKind?: ArenaParticipantSourceKind;
  campaignTitle?: string;
}

export interface LobbyPlayerView {
  id: string;
  name: string;
  isHost: boolean;
  ready: boolean;
  online: boolean;
  character?: LobbyPlayerCharacterView;
}

export interface LobbyView {
  pvpTeams?: LobbyRecord["pvpTeams"];
  id: string;
  code: string;
  name: string;
  difficulty: ArenaDifficulty;
  progressionPolicy: ArenaProgressionPolicy;
  mixedSandbox: boolean;
  sandboxEnabled: boolean;
  yourHeroRef?: PlayableHeroRef;
  compositionNotice?: string;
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
  store: {
    users: { id: string; name: string }[];
    characters: CharacterBuild[];
    playerHeroes?: Record<string, LobbyPlayerCharacterView>;
    sandboxEnabled?: boolean;
    compositionNotice?: string;
  },
  you: string | null,
  now = Date.now(),
): LobbyView {
  normalizeLobby(lobby);
  const ready = new Set(lobby.readyIds);
  const selectedRefs = lobby.playerIds.map((id) => selectedHeroRef(lobby, id));
  const progressionPolicy = deriveLobbyProgressionPolicy(selectedRefs);
  const mixedSandbox = isMixedSandboxComposition(selectedRefs);
  const yourHeroRef = you ? selectedHeroRef(lobby, you) : undefined;

  const players = lobby.playerIds.map((id) => {
    const user = store.users.find((item) => item.id === id);
    const resolvedHero = store.playerHeroes?.[id];
    const characterId = lobby.characterIds[id];
    const build = characterId
      ? store.characters.find((item) => item.id === characterId)
      : undefined;
    const online =
      lobby.status !== "closed" && isLobbyOnline(lobby.lastSeenAt?.[id], now);
    return {
      id,
      name: user?.name && !user.name.includes("@") ? user.name : "Aventureiro",
      isHost: lobby.hostId === id,
      ready: online && ready.has(id),
      online,
      character: resolvedHero
        ? resolvedHero
        : build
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
    progressionPolicy,
    mixedSandbox,
    sandboxEnabled: Boolean(store.sandboxEnabled),
    ...(yourHeroRef ? { yourHeroRef } : {}),
    ...(store.compositionNotice
      ? { compositionNotice: store.compositionNotice }
      : {}),
    protected: !!lobby.protected,
    version: lobby.version,
    observedAt: now,
    onlineCount: players.filter((p) => p.online).length,
    hostId: lobby.hostId,
    playerIds: lobby.playerIds,
    characterIds: lobby.characterIds,
    readyIds: players.filter((p) => p.ready).map((p) => p.id),
    status: lobby.status,
    arenaId: lobby.arenaId,
    startsAt: lobby.startsAt,
    startsInMs:
      lobby.startsAt === undefined ? undefined : Math.max(0, lobby.startsAt - now),
    maxPlayers: MAX_LOBBY_PLAYERS,
    you,
    players,
  };
}
