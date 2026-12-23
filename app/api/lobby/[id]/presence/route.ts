import { lobbyApi } from "@/lib/server/lobby-api";
import { lobbyBody, LobbyError } from "@/lib/server/lobby-input";
import { heartbeatRoom } from "@/lib/server/lobbies";

export function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return lobbyApi(request, async ({ userId }) => {
    const body = await lobbyBody(request);
    if (body.active !== undefined && typeof body.active !== "boolean") {
      throw new LobbyError("Pedido inválido.");
    }
    return heartbeatRoom(
      userId,
      (await context.params).id,
      body.active !== false,
    );
  });
}
