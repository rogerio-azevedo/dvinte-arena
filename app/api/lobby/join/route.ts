import { getSessionUser } from "@/lib/server/session";
import { getStore, saveStore } from "@/lib/server/store";

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "Não autenticado" }, { status: 401 });
  const { code } = (await request.json()) as { code?: string };
  const store = await getStore();
  const lobby = store.lobbies.find(
    (item) => item.code === code?.toUpperCase() && item.status === "open",
  );
  if (!lobby) return Response.json({ error: "Lobby não encontrado" }, { status: 404 });
  if (!lobby.playerIds.includes(user.id)) {
    if (lobby.playerIds.length >= 3) {
      return Response.json({ error: "Lobby cheio" }, { status: 400 });
    }
    lobby.playerIds.push(user.id);
    await saveStore();
  }
  return Response.json({ ...lobby, you: user.id });
}
