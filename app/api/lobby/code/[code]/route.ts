import { roomDetails } from "@/lib/server/lobbies";
import { lobbyApi } from "@/lib/server/lobby-api";

export function GET(
  request: Request,
  context: { params: Promise<{ code: string }> },
) {
  return lobbyApi(request, async ({ userId }) =>
    roomDetails(userId, await context.params),
  );
}
