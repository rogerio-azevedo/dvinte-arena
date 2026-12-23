import { describe, expect, test } from "vitest";
import {
  allPlayersReady,
  assignCharacter,
  canStartLobby,
  joinLobby,
  leaveLobby,
  toggleReady,
} from "./lobby-rules";
import { lobbyView } from "./lobby-view";
import type { LobbyRecord } from "./models";
import type { CharacterBuild } from "@/lib/rules/types";

function lobby(overrides: Partial<LobbyRecord> = {}): LobbyRecord {
  return {
    id: "lobby_1",
    code: "ABCD",
    hostId: "host",
    playerIds: ["host"],
    characterIds: {},
    readyIds: [],
    status: "open",
    version: 1,
    ...overrides,
  };
}

function build(id: string, name: string): CharacterBuild {
  return {
    id,
    name,
    raceId: "human",
    classId: "fighter",
    level: 2,
    alignment: "N",
    baseScores: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
    skillRanks: {},
    feats: [],
    weaponId: "longsword",
    armorId: null,
    shieldId: null,
    spells: [],
    xp: 0,
  };
}

describe("lobby rules", () => {
  test("starting requires every player to be ready", () => {
    const room = lobby({
      playerIds: ["host", "guest"],
      characterIds: { host: "pc_h", guest: "pc_g" },
      readyIds: ["host"],
    });
    expect(allPlayersReady(room)).toBe(false);
    expect(canStartLobby(room, "host")).toEqual({
      ok: false,
      error: "Todos precisam estar prontos",
      status: 400,
    });
    room.readyIds = ["host", "guest"];
    expect(canStartLobby(room, "host")).toEqual({ ok: true });
  });

  test("changing character clears ready", () => {
    const room = lobby({
      characterIds: { host: "pc_h" },
      readyIds: ["host"],
    });
    expect(assignCharacter(room, "host", "pc_other")).toEqual({ ok: true });
    expect(room.characterIds.host).toBe("pc_other");
    expect(room.readyIds).toEqual([]);
  });

  test("leaving as host hands the room to the next player", () => {
    const room = lobby({
      playerIds: ["host", "guest"],
      characterIds: { host: "pc_h", guest: "pc_g" },
      readyIds: ["host", "guest"],
    });
    expect(leaveLobby(room, "host")).toEqual({ ok: true });
    expect(room.playerIds).toEqual(["guest"]);
    expect(room.hostId).toBe("guest");
    expect(room.readyIds).toEqual(["guest"]);
    expect(room.characterIds).toEqual({ guest: "pc_g" });
    expect(room.status).toBe("open");
  });

  test("last player leaving closes the lobby", () => {
    const room = lobby();
    expect(leaveLobby(room, "host")).toEqual({ ok: true });
    expect(room.status).toBe("closed");
    expect(room.playerIds).toEqual([]);
  });

  test("ready requires a chosen character", () => {
    const room = lobby();
    expect(toggleReady(room, "host")).toEqual({
      ok: false,
      error: "Escolha um personagem antes de ficar pronto",
      status: 400,
    });
  });

  test("the sixth player can join and the seventh is refused", () => {
    const room = lobby({ playerIds: ["a", "b", "c", "d", "e"] });
    expect(joinLobby(room, "f")).toEqual({ ok: true });
    expect(room.playerIds).toEqual(["a", "b", "c", "d", "e", "f"]);
    expect(joinLobby(room, "g")).toEqual({
      ok: false,
      error: "Lobby cheio",
      status: 400,
    });
  });
});

describe("lobbyView", () => {
  test("enriches players with names, host flag, ready and character", () => {
    const room = lobby({
      playerIds: ["host", "guest"],
      characterIds: { host: "pc_h" },
      readyIds: ["host"],
      lastSeenAt: { host: 1000 },
    });
    const view = lobbyView(
      room,
      {
        users: [
          { id: "host", name: "Mestre" },
          { id: "guest", name: "Ana" },
        ],
        characters: [build("pc_h", "Thorin")],
      },
      "guest",
      1000,
    );
    expect(view.maxPlayers).toBe(6);
    expect(view.you).toBe("guest");
    expect(view.players).toEqual([
      {
        id: "host",
        name: "Mestre",
        isHost: true,
        ready: true,
        online: true,
        character: { name: "Thorin", classId: "fighter", level: 2 },
      },
      {
        id: "guest",
        name: "Ana",
        isHost: false,
        ready: false,
        online: false,
        character: undefined,
      },
    ]);
  });

  test("reports the countdown relative to the server clock", () => {
    const store = { users: [], characters: [] };
    const running = lobby({ status: "running", arenaId: "arena_1", startsAt: 10_000 });
    expect(lobbyView(running, store, null, 8_500).startsInMs).toBe(1_500);
    expect(lobbyView(running, store, null, 12_000).startsInMs).toBe(0);
    expect(lobbyView(lobby(), store, null, 8_500).startsInMs).toBeUndefined();
  });
});
