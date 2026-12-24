import { lobbyBody, LobbyError } from "@/lib/server/lobby-input";
import { changeRoom } from "@/lib/server/lobbies";
import { lobbyApi } from "@/lib/server/lobby-api";

export function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return lobbyApi(request, async ({ userId }) => {
    const body = await lobbyBody(request);
    if (Object.keys(body).length > 0) {
      throw new LobbyError(
        "A política e a composição da partida são definidas exclusivamente pelo servidor.",
        400,
      );
    }
    return changeRoom(userId, (await context.params).id, "start");
  });
}
