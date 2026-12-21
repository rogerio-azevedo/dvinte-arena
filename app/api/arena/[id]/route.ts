import { loadArena } from "@/lib/server/arenas";
import { getSessionUser } from "@/lib/server/session";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getSessionUser();
  const { id } = await context.params;
  const found = await loadArena(id);
  if (!found) return Response.json({ error: "Arena não encontrada" }, { status: 404 });
  return Response.json({
    id: found.id,
    title: found.title,
    stage: found.stage,
    builds: found.builds,
    combat: found.combat,
    you: user?.id ?? null,
  });
}
