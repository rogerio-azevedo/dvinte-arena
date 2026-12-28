import { isPersonal } from "@/lib/minis/personal";
import { canEquip } from "@/lib/server/personal-tokens";
import { replaceToken } from "@/lib/game/token";
import { updateOwnedBuild } from "@/lib/server/owned-build";
import { getSessionUser } from "@/lib/server/session";

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "Não autenticado" }, { status: 401 });
  const { id } = await context.params;
  const body = (await request.json().catch(() => null)) as { tokenId?: unknown } | null;
  if (!body || typeof body.tokenId !== "string") {
    return Response.json({ error: "Pedido incompleto" }, { status: 400 });
  }
  const tokenId = body.tokenId;
  if (isPersonal(tokenId) && !await canEquip(user.id, tokenId)) {
    return Response.json({ error: "Esse token não pertence à sua biblioteca." }, { status: 403 });
  }
  const result = await updateOwnedBuild(user.id, id, (current) =>
    replaceToken(current, tokenId),
  );
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
  return Response.json({ character: result.character });
}
