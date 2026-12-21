import { normalizeLobby, toggleReady } from "@/lib/server/lobby-rules";
import { loadLobby, lobbyViewFor, saveLobby } from "@/lib/server/lobbies";
import { getSessionUser } from "@/lib/server/session";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "Não autenticado" }, { status: 401 });
  const { id } = await context.params;
  const lobby = await loadLobby(id);
  if (!lobby) return Response.json({ error: "Lobby não encontrado" }, { status: 404 });
  normalizeLobby(lobby);
  const result = toggleReady(lobby, user.id);
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
  const saved = await saveLobby(lobby);
  return Response.json(await lobbyViewFor(saved, user.id));
}
