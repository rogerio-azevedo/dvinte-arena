import { arenaPayload } from "@/lib/server/arena-payload";
import { loadArena } from "@/lib/server/arenas";
import { getSessionUser } from "@/lib/server/session";
import { applyTradeCommand, parseTradeCommand } from "@/lib/server/trades";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "Não autenticado" }, { status: 401 });
  const { id } = await context.params;
  const command = parseTradeCommand(await request.json());
  if (!command) return Response.json({ error: "Pedido incompleto" }, { status: 400 });
  const result = await applyTradeCommand(id, user.id, command);
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
  const found = await loadArena(id);
  if (!found) return Response.json({ error: "Arena não encontrada" }, { status: 404 });
  return Response.json(arenaPayload(found, user.id));
}
