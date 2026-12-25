import { applyPlayerAction } from "@/lib/game/arena-session";
import { currentActor } from "@/lib/rules/combat/engine";
import type { CombatAction } from "@/lib/rules/types";
import { arenaPayload } from "@/lib/server/arena-payload";
import { authorizeArenaParticipant, loadArena, saveArena } from "@/lib/server/arenas";
import { getSessionUser } from "@/lib/server/session";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getSessionUser(request);
  if (!user) return Response.json({ error: "Não autenticado" }, { status: 401 });
  const { id } = await context.params;
  const action = (await request.json().catch(() => null)) as CombatAction | null;
  if (!action || typeof action.actorId !== "string" || typeof action.type !== "string")
    return Response.json({ error: "Ação inválida" }, { status: 400 });
  const found = await loadArena(id);
  const access = await authorizeArenaParticipant(found, user.id, {
    mutate: true,
    surface: "arena_action",
  });
  if (!access.ok || !found) {
    return Response.json(
      { error: access.ok ? "Arena não encontrada" : access.error },
      { status: access.ok ? 404 : access.status },
    );
  }
  if (found.combat.status !== "active") return Response.json({ error: "Partida encerrada" }, { status: 409 });
  const pendingShield = found.combat.pendingHellfireShield;
  const reactingShield =
    action.type === "hellfire-shield-react" || action.type === "decline-hellfire-shield";
  const pending = found.combat.pendingAoo;
  const reacting = action.type === "aoo" || action.type === "decline-aoo";
  if (pendingShield) {
    const defender = found.combat.combatants.find((c) => c.id === pendingShield.defenderId);
    if (!reactingShield) {
      return Response.json(
        { error: "Há uma reação pendente de Escudo Infernal" },
        { status: 400 },
      );
    }
    if (!defender || defender.ownerId !== user.id) {
      return Response.json({ error: "Não é a sua reação" }, { status: 403 });
    }
    if (action.actorId !== defender.id) {
      return Response.json({ error: "Ação de outro token" }, { status: 400 });
    }
  } else if (reactingShield) {
    const defender = found.combat.combatants.find((c) => c.id === action.actorId);
    if (!defender || defender.ownerId !== user.id) {
      return Response.json({ error: "Não é a sua reação" }, { status: 403 });
    }
    return Response.json(arenaPayload(found, user.id));
  } else if (pending) {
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
    return Response.json(arenaPayload(found, user.id));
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
    found.combat = applyPlayerAction(found.combat, action, {
      autoMonsters: found.mode !== "pvp",
      revealHpInLog: found.mode === "pvp" ? () => false : undefined,
    });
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
  return Response.json(arenaPayload(saved.arena, user.id));
}
