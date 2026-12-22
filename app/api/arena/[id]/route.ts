import { applyPlayerAction, expiredAooDecline, expiredDisabledTurn, expiredIdleTurn } from "@/lib/game/arena-session";
import { arenaPayload } from "@/lib/server/arena-payload";
import { loadArena, saveArena } from "@/lib/server/arenas";
import { getSessionUser } from "@/lib/server/session";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "Não autenticado" }, { status: 401 });
  const { id } = await context.params;
  let found = await loadArena(id);
  if (!found?.builds.some(build => build.ownerId === user.id)) return Response.json({ error: "Arena não encontrada" }, { status: 404 });
  const since = found.updatedAt.getTime();
  const now = Date.now();
  const decline = expiredAooDecline(found.combat, since, now);
  const skip = decline ? null : expiredDisabledTurn(found.combat, since, now);
  const idle = decline || skip ? null : expiredIdleTurn(found.combat, since, now);
  const expired = decline ?? skip ?? idle;
  if (expired) {
    found.combat = applyPlayerAction(found.combat, expired);
    found.log.push(expired);
    const saved = await saveArena(found);
    found = saved.ok ? saved.arena : await loadArena(id);
    if (!found?.builds.some(build => build.ownerId === user.id)) return Response.json({ error: "Arena não encontrada" }, { status: 404 });
  }
  return Response.json(arenaPayload(found, user.id), { headers: { "Cache-Control": "private, no-store" } });
}
