export const LOBBY_PRESENCE_TTL_MS = 125_000;
export const LOBBY_HEARTBEAT_MS = 15_000;

export function isLobbyOnline(lastSeenAt: number | undefined, now = Date.now()) {
  return lastSeenAt !== undefined && lastSeenAt > now - LOBBY_PRESENCE_TTL_MS;
}
