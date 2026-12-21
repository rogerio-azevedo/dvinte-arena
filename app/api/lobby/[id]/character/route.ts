import { getCharacter } from "@/lib/server/characters";
import { assignCharacter, normalizeLobby } from "@/lib/server/lobby-rules";
import { loadLobby, lobbyViewFor, saveLobby } from "@/lib/server/lobbies";
import { getSessionUser } from "@/lib/server/session";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "Não autenticado" }, { status: 401 });
  const { id } = await context.params;
  const { characterId } = (await request.json()) as { characterId: string };
  const owned = await getCharacter(characterId, user.id);
  if (!owned) return Response.json({ error: "Personagem não encontrado" }, { status: 404 });
  const lobby = await loadLobby(id);
  if (!lobby) return Response.json({ error: "Lobby não encontrado" }, { status: 404 });
  normalizeLobby(lobby);
  const result = assignCharacter(lobby, user.id, characterId);
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
  const saved = await saveLobby(lobby);
  return Response.json(await lobbyViewFor(saved, user.id));
}
