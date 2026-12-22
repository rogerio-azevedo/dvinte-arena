import { enterRoom } from "@/lib/server/lobbies";
import { lobbyApi } from "@/lib/server/lobby-api";
import { lobbyBody } from "@/lib/server/lobby-input";

export function POST(request: Request) {
  return lobbyApi(request, async ({ userId }) =>
    enterRoom(userId, await lobbyBody(request)),
  );
}
