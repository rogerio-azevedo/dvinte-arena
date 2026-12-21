import { getSessionUser } from "@/lib/server/session";
import { getStore } from "@/lib/server/store";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getSessionUser();
  const { id } = await context.params;
  const store = await getStore();
  const arena = store.arenas.find((item) => item.id === id);
  if (!arena) return Response.json({ error: "Arena não encontrada" }, { status: 404 });
  return Response.json({
    id: arena.id,
    title: arena.title,
    stage: arena.stage,
    builds: arena.builds,
    combat: arena.combat,
    you: user?.id ?? null,
  });
}
