import { applyPlayerAction } from "@/lib/game/arena-session";
import { currentActor } from "@/lib/rules/combat/engine";
import type { CombatAction } from "@/lib/rules/types";
import { loadArena, saveArena } from "@/lib/server/arenas";
import { getSessionUser } from "@/lib/server/session";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "Não autenticado" }, { status: 401 });
  const { id } = await context.params;
  const action = (await request.json()) as CombatAction;
  const found = await loadArena(id);
  if (!found) return Response.json({ error: "Arena não encontrada" }, { status: 404 });
  const pending = found.combat.pendingAoo;
  const reacting = action.type === "aoo" || action.type === "decline-aoo";
  if (pending) {
    const reactor = found.combat.combatants.find((c) => c.id === pending.reactorId);
    if (!reacting) {
      return Response.json({ error: "Há um ataque de oportunidade pendente" }, { status: 400 });
    }
    if (!reactor || reactor.ownerId !== user.id) {
      return Response.json({ error: "Não é a sua reação" }, { status: 403 });
    }
    if (action.actorId !== reactor.id) {
      return Response.json({ error: "Ação de outro token" }, { status: 400 });
    }
  } else if (reacting) {
    const reactor = found.combat.combatants.find((c) => c.id === action.actorId);
    if (!reactor || reactor.ownerId !== user.id) {
      return Response.json({ error: "Não é a sua reação" }, { status: 403 });
    }
    return Response.json({
      id: found.id,
      title: found.title,
      stage: found.stage,
      builds: found.builds,
      combat: found.combat,
      you: user.id,
    });
  } else {
    const actor = currentActor(found.combat);
    if (actor.ownerId !== user.id) {
      return Response.json({ error: "Não é o seu turno" }, { status: 403 });
    }
    if (action.actorId !== actor.id) {
      return Response.json({ error: "Ação de outro token" }, { status: 400 });
    }
  }
  try {
    found.combat = applyPlayerAction(found.combat, action);
    found.log.push(action);
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Ação ilegal" },
      { status: 400 },
    );
  }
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
