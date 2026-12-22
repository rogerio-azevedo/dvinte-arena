import { createLobby } from "@/lib/server/lobbies";
import { lobbyApi } from "@/lib/server/lobby-api";
import { listRooms } from "@/lib/server/lobby-directory";
import { LobbyError, lobbyBody } from "@/lib/server/lobby-input";

export function POST(request: Request) {
  return lobbyApi(request, async ({ userId }) => {
    const input = await lobbyBody(request);
    if ("password" in input && process.env.LOBBY_PASSWORDS_ENABLED !== "true")
      throw new LobbyError("Criação de salas com senha indisponível.", 503);
    return createLobby(userId, input);
  });
}

export function GET(request: Request) {
  return lobbyApi(request, ({ userId }) =>
    listRooms(userId, new URL(request.url).searchParams),
  );
}
