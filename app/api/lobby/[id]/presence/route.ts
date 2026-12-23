import { lobbyApi } from "@/lib/server/lobby-api";
import { heartbeatRoom } from "@/lib/server/lobbies";

export function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return lobbyApi(request, async ({ userId }) => heartbeatRoom(userId, (await context.params).id));
}
