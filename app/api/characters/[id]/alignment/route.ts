import { replaceAlignment } from "@/lib/game/alignment";
import { updateOwnedBuild } from "@/lib/server/owned-build";
import { getSessionUser } from "@/lib/server/session";

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "Não autenticado" }, { status: 401 });
  const { id } = await context.params;
  const body = (await request.json().catch(() => null)) as { alignment?: unknown } | null;
  if (!body || typeof body.alignment !== "string") {
    return Response.json({ error: "Pedido incompleto" }, { status: 400 });
  }
  const nextAlignment = body.alignment;
  const result = await updateOwnedBuild(user.id, id, (current) =>
    replaceAlignment(current, nextAlignment),
  );
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
  return Response.json({ character: result.character });
}
