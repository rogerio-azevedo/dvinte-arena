import { applyPlayerAction, expiredAooDecline } from "@/lib/game/arena-session";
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
  if (decline) {
    found.combat = applyPlayerAction(found.combat, decline);
    found.log.push(decline);
    const saved = await saveArena(found);
    found = saved.ok ? saved.arena : await loadArena(id);
    if (!found) return Response.json({ error: "Arena não encontrada" }, { status: 404 });
  }
  return Response.json({
    id: found.id,
    title: found.title,
    stage: found.stage,
    builds: found.builds,
    combat: found.combat,
    you: user?.id ?? null,
  });
}
