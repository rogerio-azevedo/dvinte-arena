import { changeEquipment } from "@/lib/server/equipment";
import { getSessionUser } from "@/lib/server/session";
import type { EquipSlot } from "@/lib/rules/types";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "Não autenticado" }, { status: 401 });
  const { id } = await context.params;
  const body = (await request.json()) as {
    action?: "equip" | "unequip" | "attach-clasp" | "detach-clasp";
    itemId?: string;
    slot?: EquipSlot;
    claspInstanceId?: string;
    targetInstanceId?: string;
    targetSlot?: EquipSlot;
  };
  if (body.action === "equip" && body.itemId) {
    const result = await changeEquipment(user.id, id, { action: "equip", itemId: body.itemId, slot: body.slot });
    if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
    return Response.json({ character: result.character });
  }
  if (body.action === "unequip" && body.slot) {
    const result = await changeEquipment(user.id, id, { action: "unequip", slot: body.slot });
    if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
    return Response.json({ character: result.character });
  }
  if (body.action === "attach-clasp" && (body.targetSlot || body.targetInstanceId)) {
    const result = await changeEquipment(user.id, id, {
      action: "attach-clasp",
      claspInstanceId: body.claspInstanceId,
      targetInstanceId: body.targetInstanceId,
      targetSlot: body.targetSlot,
    });
    if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
    return Response.json({ character: result.character });
  }
  if (body.action === "detach-clasp" && (body.claspInstanceId || body.targetSlot || body.targetInstanceId)) {
    const result = await changeEquipment(user.id, id, {
      action: "detach-clasp",
      claspInstanceId: body.claspInstanceId,
      targetInstanceId: body.targetInstanceId,
      targetSlot: body.targetSlot,
    });
    if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
    return Response.json({ character: result.character });
  }
  return Response.json({ error: "Pedido incompleto" }, { status: 400 });
}
