import { createLobby } from "@/lib/server/lobbies";
import { lobbyApi } from "@/lib/server/lobby-api";
import { listRooms } from "@/lib/server/lobby-directory";
import { lobbyBody } from "@/lib/server/lobby-input";

export function POST(request: Request) {
  return lobbyApi(request, async ({ userId }) =>
    createLobby(userId, await lobbyBody(request)),
  );
}

export function GET(request: Request) {
  return lobbyApi(request, ({ userId }) =>
    listRooms(userId, new URL(request.url).searchParams),
  );
}
