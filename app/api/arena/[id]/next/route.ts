import { settleVictory, startArenaCombat } from "@/lib/game/arena-session";
import { MAX_STAGE } from "@/lib/game/progression";
import { publishArena } from "@/lib/server/arena-bus";
import { getSessionUser } from "@/lib/server/session";
import { getStore, saveStore } from "@/lib/server/store";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "Não autenticado" }, { status: 401 });
  const { id } = await context.params;
  const store = await getStore();
  const arena = store.arenas.find((item) => item.id === id);
  if (!arena) return Response.json({ error: "Arena não encontrada" }, { status: 404 });
  if (arena.combat.status !== "party_won") {
    return Response.json({ error: "A etapa ainda não foi vencida" }, { status: 400 });
  }
  arena.builds = settleVictory(arena.builds, arena.combat);
  if (arena.stage >= MAX_STAGE) {
    await saveStore();
    publishArena(arena.id);
    return Response.json({
      id: arena.id,
      title: "A arena terminou",
      stage: arena.stage,
      builds: arena.builds,
      combat: arena.combat,
      you: user.id,
    });
  }
  arena.stage += 1;
  arena.seed = (arena.seed + 17) % 100000;
  const started = startArenaCombat({
    builds: arena.builds,
    stage: arena.stage,
    seed: arena.seed,
  });
  arena.combat = started.combat;
  arena.title = started.title;
  arena.log = [];
  await saveStore();
  publishArena(arena.id);
  return Response.json({
    id: arena.id,
    title: arena.title,
    stage: arena.stage,
    builds: arena.builds,
    combat: arena.combat,
    you: user.id,
  });
}
