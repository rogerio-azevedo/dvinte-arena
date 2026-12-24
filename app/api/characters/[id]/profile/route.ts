import { applyProfileUpdate, type ProfileUpdateInput } from "@/lib/game/profile";
import { updateOwnedBuild } from "@/lib/server/owned-build";
import { getSessionUser } from "@/lib/server/session";

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "Não autenticado" }, { status: 401 });
  const { id } = await context.params;
  const body = (await request.json().catch(() => null)) as ProfileUpdateInput | null;
  if (!body || typeof body !== "object") {
    return Response.json({ error: "Pedido incompleto" }, { status: 400 });
  }
  const result = await updateOwnedBuild(user.id, id, (current) =>
    applyProfileUpdate(current, {
      ...(body.name !== undefined ? { name: body.name } : {}),
      ...(body.profile !== undefined ? { profile: body.profile } : {}),
      ...(body.portrait !== undefined ? { portrait: body.portrait } : {}),
    }),
  );
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
  return Response.json({
    character: {
      ...result.character,
      ownerName: result.character.ownerName ?? user.name,
    },
  });
}
