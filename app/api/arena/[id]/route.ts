import { applyPlayerAction, expiredAooDecline, expiredDisabledTurn } from "@/lib/game/arena-session";
import { arenaPayload } from "@/lib/server/arena-payload";
import { loadArena, saveArena } from "@/lib/server/arenas";
import { getSessionUser } from "@/lib/server/session";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getSessionUser();
  const { id } = await context.params;
  let found = await loadArena(id);
  if (!found) return Response.json({ error: "Arena não encontrada" }, { status: 404 });
  const decline = expiredAooDecline(found.combat, found.updatedAt.getTime(), Date.now());
  const skip = decline ? null : expiredDisabledTurn(found.combat, found.updatedAt.getTime(), Date.now());
  const expired = decline ?? skip;
  if (expired) {
    found.combat = applyPlayerAction(found.combat, expired);
    found.log.push(expired);
    const saved = await saveArena(found);
    found = saved.ok ? saved.arena : await loadArena(id);
    if (!found) return Response.json({ error: "Arena não encontrada" }, { status: 404 });
  }
  return Response.json(arenaPayload(found, user?.id ?? null));
}
