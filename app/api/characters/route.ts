import { getSessionUser } from "@/lib/server/session";
import { getStore, saveStore } from "@/lib/server/store";
import type { CharacterBuild } from "@/lib/rules/types";

export async function GET() {
  const user = await getSessionUser();
  const store = await getStore();
  const characters = user
    ? store.characters.filter((c) => c.ownerId === user.id)
    : [];
  return Response.json({ characters });
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "Não autenticado" }, { status: 401 });
  const build = (await request.json()) as CharacterBuild;
  const store = await getStore();
  const next = { ...build, ownerId: user.id };
  const index = store.characters.findIndex((c) => c.id === next.id);
  if (index >= 0) store.characters[index] = next;
  else store.characters.push(next);
  await saveStore();
  return Response.json({ character: next });
}
