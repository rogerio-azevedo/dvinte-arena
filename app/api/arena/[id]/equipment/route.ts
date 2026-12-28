import { z } from "zod";
import { applyInventoryEquipmentCommand } from "@/lib/game/inventory";
import { arenaPayload } from "@/lib/server/arena-payload";
import { authorizeArenaParticipant, loadArena, saveArena } from "@/lib/server/arenas";
import { getSessionUser } from "@/lib/server/session";

const slot = z.enum(["weapon", "weapon2", "armor", "shield", "head", "eyes", "neck", "shoulders", "body", "torso", "arms", "hands", "ring1", "ring2", "waist", "feet"]);
const token = z.string().trim().min(1).max(160);
const input = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("equip"), itemId: token, slot: slot.optional() }),
  z.strictObject({ action: z.literal("unequip"), slot }),
  z.strictObject({ action: z.literal("attach-clasp"), targetSlot: slot.optional(), targetInstanceId: token.optional(), claspInstanceId: token.optional() })
    .refine((cmd) => Boolean(cmd.targetSlot || cmd.targetInstanceId)),
  z.strictObject({ action: z.literal("detach-clasp"), targetSlot: slot.optional(), targetInstanceId: token.optional(), claspInstanceId: token.optional() })
    .refine((cmd) => Boolean(cmd.targetSlot || cmd.targetInstanceId || cmd.claspInstanceId)),
]);

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "Não autenticado" }, { status: 401 });
  const { id } = await context.params;

  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "Pedido incompleto" }, { status: 400 });
  }
  const body = parsed.data;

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
  const result = applyInventoryEquipmentCommand(current, body, {
    isTransformed: Boolean(found.combat.combatants.find((actor) => actor.id === access.participant.instanceId)?.activeTransformation),
  });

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
