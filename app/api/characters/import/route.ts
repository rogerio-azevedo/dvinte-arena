import { importCharacters } from "@/lib/server/characters";
import { getSessionUser } from "@/lib/server/session";
import type { CharacterBuild } from "@/lib/rules/types";

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "Não autenticado" }, { status: 401 });
  const body = (await request.json()) as { characters?: CharacterBuild[] };
  const imported = await importCharacters(user.id, body.characters ?? []);
  return Response.json({ imported });
}
