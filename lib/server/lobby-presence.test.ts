import { describe, expect, test } from "vitest";
import { isLobbyOnline, LOBBY_PRESENCE_TTL_MS } from "./lobby-presence";
import { lobbyView } from "./lobby-view";
import type { LobbyRecord } from "./models";

describe("presença do lobby", () => {
  const now = 300_000;
  const record: LobbyRecord = { id: "room", code: "ABCD", hostId: "host", playerIds: ["host","guest"], characterIds: {}, readyIds: ["host","guest"], status: "open", version: 1, lastSeenAt: { guest: now - 1000 } };
  const store = { characters: [], users: [] };
  test("inscrição antiga não é conexão ativa nem prontidão", () => {
    const view = lobbyView(record, store, "guest", now);
    expect(view.hostId).toBe("host");
    expect(view.onlineCount).toBe(1);
    expect(view.playerIds).toEqual(["host","guest"]);
    expect(view.readyIds).toEqual(["guest"]);
    expect(view.players[0]).toMatchObject({ online: false, ready: false });
    expect(record.readyIds).toEqual(["host","guest"]);
  });
  test("TTL inclui margem de timer em segundo plano e expira sem encerramento artificial", () => {
    expect(isLobbyOnline(now - 60_000, now)).toBe(true);
    expect(isLobbyOnline(now - LOBBY_PRESENCE_TTL_MS, now)).toBe(false);
    expect(isLobbyOnline(undefined, now)).toBe(false);
    expect(lobbyView(record, store, "guest", now + LOBBY_PRESENCE_TTL_MS + 1).onlineCount).toBe(0);
  });
  test("último pulso de uma das abas basta e fechar sala nunca mostra online", () => {
    const active = { ...record, lastSeenAt: { host: now } };
    expect(lobbyView(active, store, "host", now).onlineCount).toBe(1);
    expect(lobbyView({ ...active, status: "closed" }, store, "host", now).onlineCount).toBe(0);
  });
});
