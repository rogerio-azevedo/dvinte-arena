import { listCharacters, upsertCharacter } from "@/lib/server/characters";
import { getSessionUser } from "@/lib/server/session";
import type { CharacterBuild } from "@/lib/rules/types";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return Response.json({ characters: [], authenticated: false });
  return Response.json({ characters: await listCharacters(user.id), authenticated: true });
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "Não autenticado" }, { status: 401 });
  const build = (await request.json()) as CharacterBuild;
  const result = await upsertCharacter(user.id, build, { ownerName: user.name });
  if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
  return Response.json({ character: result.character });
}
