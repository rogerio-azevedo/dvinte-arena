import { normalizeLobby } from "@/lib/server/lobby-rules";
import { loadLobby, lobbyViewFor } from "@/lib/server/lobbies";
import { getSessionUser } from "@/lib/server/session";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getSessionUser();
  const { id } = await context.params;
  const lobby = await loadLobby(id);
  if (!lobby) return Response.json({ error: "Lobby não encontrado" }, { status: 404 });
  normalizeLobby(lobby);
  return Response.json(await lobbyViewFor(lobby, user?.id ?? null));
}
