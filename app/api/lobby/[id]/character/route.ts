import { lobbyBody } from "@/lib/server/lobby-input";
import { changeRoom } from "@/lib/server/lobbies";
import { lobbyApi } from "@/lib/server/lobby-api";

export function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  return lobbyApi(request, async ({ userId }) =>
    changeRoom(
      userId,
      (await context.params).id,
      "character",
      (await lobbyBody(request)).characterId,
    ),
  );
}
