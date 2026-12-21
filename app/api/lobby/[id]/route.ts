import { getSessionUser } from "@/lib/server/session";
import { getStore } from "@/lib/server/store";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getSessionUser();
  const { id } = await context.params;
  const store = await getStore();
  const lobby = store.lobbies.find((item) => item.id === id);
  if (!lobby) return Response.json({ error: "Lobby não encontrado" }, { status: 404 });
  return Response.json({ ...lobby, you: user?.id ?? null });
}
