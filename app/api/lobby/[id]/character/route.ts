import { getSessionUser } from "@/lib/server/session";
import { getStore, saveStore } from "@/lib/server/store";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "Não autenticado" }, { status: 401 });
  const { id } = await context.params;
  const { characterId } = (await request.json()) as { characterId: string };
  const store = await getStore();
  const lobby = store.lobbies.find((item) => item.id === id);
  if (!lobby) return Response.json({ error: "Lobby não encontrado" }, { status: 404 });
  lobby.characterIds[user.id] = characterId;
  await saveStore();
  return Response.json({ ...lobby, you: user.id });
}
