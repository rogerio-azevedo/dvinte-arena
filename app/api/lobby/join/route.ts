import { joinLobby, normalizeLobby } from "@/lib/server/lobby-rules";
import { loadLobbyByCode, lobbyViewFor, saveLobby } from "@/lib/server/lobbies";
import { getSessionUser } from "@/lib/server/session";

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "Não autenticado" }, { status: 401 });
  const { code } = (await request.json()) as { code?: string };
  const lobby = code ? await loadLobbyByCode(code) : null;
  if (!lobby) return Response.json({ error: "Lobby não encontrado" }, { status: 404 });
  normalizeLobby(lobby);
  const alreadyIn = lobby.playerIds.includes(user.id);
  const result = joinLobby(lobby, user.id);
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
  const saved = alreadyIn ? lobby : await saveLobby(lobby);
  return Response.json(await lobbyViewFor(saved, user.id));
}
