import { getSessionUser } from "@/lib/server/session";
import { getStore, newCode, newId, saveStore } from "@/lib/server/store";

export async function POST() {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "Não autenticado" }, { status: 401 });
  const store = await getStore();
  const lobby = {
    id: newId("lobby"),
    code: newCode(),
    hostId: user.id,
    playerIds: [user.id],
    characterIds: {},
    status: "open" as const,
  };
  store.lobbies.push(lobby);
  await saveStore();
  return Response.json({ ...lobby, you: user.id });
}
