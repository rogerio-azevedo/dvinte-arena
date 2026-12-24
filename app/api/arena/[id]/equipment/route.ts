import { equipItem, unequipItem } from "@/lib/game/inventory";
import type { EquipSlot } from "@/lib/rules/types";
import { arenaPayload } from "@/lib/server/arena-payload";
import { authorizeArenaParticipant, loadArena, saveArena } from "@/lib/server/arenas";
import { getSessionUser } from "@/lib/server/session";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "Não autenticado" }, { status: 401 });
  const { id } = await context.params;

  const body = (await request.json().catch(() => null)) as {
    action?: "equip" | "unequip";
    itemId?: string;
    slot?: EquipSlot;
  } | null;

  if (!body || (body.action !== "equip" && body.action !== "unequip")) {
    return Response.json({ error: "Pedido incompleto" }, { status: 400 });
  }

  const found = await loadArena(id);
  const access = await authorizeArenaParticipant(found, user.id, {
    mutate: true,
    surface: "arena_sandbox_equipment",
  });
  if (!access.ok || !found) {
    return Response.json(
      { error: access.ok ? "Arena não encontrada" : access.error },
      { status: access.ok ? 404 : access.status },
    );
  }
  if (found.progressionPolicy !== "sandbox") {
    return Response.json(
      { error: "Esta rota opera exclusivamente em partidas Arena Sandbox." },
      { status: 400 },
    );
  }
  if (found.mode === "pvp") {
    return Response.json(
      { error: "Equipamento não pode ser alterado em partidas PvP." },
      { status: 409 },
    );
  }
  if (found.combat.status === "active") {
    return Response.json(
      { error: "Ajuste de equipamento só é permitido entre etapas." },
      { status: 409 },
    );
  }

  const current = access.participant.buildSnapshot;
  const result =
    body.action === "equip" && body.itemId
      ? equipItem(current, body.itemId, body.slot)
      : body.action === "unequip" && body.slot
        ? unequipItem(current, body.slot)
        : { ok: false as const, error: "Pedido incompleto" };

  if (!result.ok) {
    return Response.json({ error: result.error }, { status: 400 });
  }

  const nextBuild = {
    ...result.build,
    id: access.participant.instanceId,
    ownerId: access.participant.userId,
  };
  found.builds = found.builds.map((b) =>
    b.id === access.participant.instanceId ? nextBuild : b,
  );

  const saved = await saveArena(found);
  if (!saved.ok) {
    return Response.json({ error: "A arena mudou, recarregue" }, { status: 409 });
  }

  return Response.json({
    character: nextBuild,
    arena: arenaPayload(saved.arena, user.id),
  });
}
