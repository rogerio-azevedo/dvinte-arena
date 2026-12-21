import { settleVictory, startArenaCombat } from "@/lib/game/arena-session";
import { MAX_STAGE } from "@/lib/game/progression";
import { loadArena, saveArena } from "@/lib/server/arenas";
import { persistProgress } from "@/lib/server/progress";
import { getSessionUser } from "@/lib/server/session";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "Não autenticado" }, { status: 401 });
  const { id } = await context.params;
  const found = await loadArena(id);
  if (!found) return Response.json({ error: "Arena não encontrada" }, { status: 404 });
  if (found.combat.status !== "party_won") {
    return Response.json({ error: "A etapa ainda não foi vencida" }, { status: 400 });
  }
  const before = found.builds;
  found.builds = settleVictory(found.builds, found.combat);
  await persistProgress({
    before,
    after: found.builds,
    stage: found.stage,
    arenaId: found.id,
  });
  if (found.stage >= MAX_STAGE) {
    const saved = await saveArena(found);
    if (!saved.ok) {
      return Response.json({ error: "A arena mudou, recarregue" }, { status: 409 });
    }
    return Response.json({
      id: saved.arena.id,
      title: "A arena terminou",
      stage: saved.arena.stage,
      builds: saved.arena.builds,
      combat: saved.arena.combat,
      you: user.id,
    });
  }
  found.stage += 1;
  found.seed = (found.seed + 17) % 100000;
  const started = startArenaCombat({
    builds: found.builds,
    stage: found.stage,
    seed: found.seed,
  });
  found.combat = started.combat;
  found.title = started.title;
  found.log = [];
  const saved = await saveArena(found);
  if (!saved.ok) {
    return Response.json({ error: "A arena mudou, recarregue" }, { status: 409 });
  }
  return Response.json({
    id: saved.arena.id,
    title: saved.arena.title,
    stage: saved.arena.stage,
    builds: saved.arena.builds,
    combat: saved.arena.combat,
    you: user.id,
  });
}
