import { arenaPayload } from "@/lib/server/arena-payload";
import { loadArena } from "@/lib/server/arenas";
import { grantArenaReward } from "@/lib/server/rewards";
import { getSessionUser } from "@/lib/server/session";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "Não autenticado" }, { status: 401 });
  const { id } = await context.params;
  const granted = await grantArenaReward(id, user.id);
  if (!granted.ok) return Response.json({ error: granted.error }, { status: granted.status });
  const found = await loadArena(id);
  if (!found) return Response.json({ error: "Arena não encontrada" }, { status: 404 });
  found.builds = granted.builds;
  return Response.json(arenaPayload(found, user.id));
}
