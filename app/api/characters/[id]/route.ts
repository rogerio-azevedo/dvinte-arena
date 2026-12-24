import { deleteCharacter, getCharacter, upsertCharacter } from "@/lib/server/characters";
import { getSessionUser } from "@/lib/server/session";
import type { CharacterBuild } from "@/lib/rules/types";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "Não autenticado" }, { status: 401 });
  const { id } = await context.params;
  const found = await getCharacter(id, user.id);
  if (!found) return Response.json({ error: "Personagem não encontrado" }, { status: 404 });
  return Response.json({ character: found });
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "Não autenticado" }, { status: 401 });
  const { id } = await context.params;
  const build = (await request.json()) as CharacterBuild;
  const result = await upsertCharacter(user.id, { ...build, id }, { ownerName: user.name });
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
  return Response.json({ character: result.character });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "Não autenticado" }, { status: 401 });
  const { id } = await context.params;
  const result = await deleteCharacter(id, user.id);
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
  return Response.json({ ok: true });
}
