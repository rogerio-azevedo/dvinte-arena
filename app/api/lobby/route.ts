import { createLobby, lobbyViewFor } from "@/lib/server/lobbies";
import { getSessionUser } from "@/lib/server/session";

export async function POST() {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "Não autenticado" }, { status: 401 });
  const lobby = await createLobby(user.id);
  return Response.json(await lobbyViewFor(lobby, user.id));
}
