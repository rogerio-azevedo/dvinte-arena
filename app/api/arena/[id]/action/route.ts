import { applyPlayerAction } from "@/lib/game/arena-session";
import { currentActor } from "@/lib/rules/combat/engine";
import type { CombatAction } from "@/lib/rules/types";
import { publishArena } from "@/lib/server/arena-bus";
import { getSessionUser } from "@/lib/server/session";
import { getStore, saveStore } from "@/lib/server/store";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "Não autenticado" }, { status: 401 });
  const { id } = await context.params;
  const action = (await request.json()) as CombatAction;
  const store = await getStore();
  const arena = store.arenas.find((item) => item.id === id);
  if (!arena) return Response.json({ error: "Arena não encontrada" }, { status: 404 });
  const pending = arena.combat.pendingAoo;
  if (pending) {
    const reactor = arena.combat.combatants.find((c) => c.id === pending.reactorId);
    if (action.type !== "aoo" && action.type !== "decline-aoo") {
      return Response.json({ error: "Há um ataque de oportunidade pendente" }, { status: 400 });
    }
    if (!reactor || reactor.ownerId !== user.id) {
      return Response.json({ error: "Não é a sua reação" }, { status: 403 });
    }
    if (action.actorId !== reactor.id) {
      return Response.json({ error: "Ação de outro token" }, { status: 400 });
    }
  } else {
    const actor = currentActor(arena.combat);
    if (actor.ownerId !== user.id) {
      return Response.json({ error: "Não é o seu turno" }, { status: 403 });
    }
    if (action.actorId !== actor.id) {
      return Response.json({ error: "Ação de outro token" }, { status: 400 });
    }
  }
  try {
    arena.combat = applyPlayerAction(arena.combat, action);
    arena.log.push(action);
    await saveStore();
    publishArena(arena.id);
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Ação ilegal" },
      { status: 400 },
    );
  }
  return Response.json({
    id: arena.id,
    title: arena.title,
    stage: arena.stage,
    builds: arena.builds,
    combat: arena.combat,
    you: user.id,
  });
}
