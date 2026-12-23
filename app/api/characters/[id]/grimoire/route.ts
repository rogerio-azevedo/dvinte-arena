import {
  executeCharacterGrimoireCommand,
  GrimoireCommandSchema,
} from "@/lib/server/grimoire";
import { getSessionUser } from "@/lib/server/session";

export async function POST(
  request: Request,
  context: RouteContext<"/api/characters/[id]/grimoire">,
) {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "Não autenticado" }, { status: 401 });

  const { id } = await context.params;
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return Response.json({ error: "JSON inválido." }, { status: 400 });
  }

  const parsed = GrimoireCommandSchema.safeParse(rawBody);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Comando de grimório inválido." },
      { status: 400 },
    );
  }

  const result = await executeCharacterGrimoireCommand(user.id, id, parsed.data);
  if (!result.ok) {
    return Response.json({ error: result.error }, { status: result.status });
  }

  return Response.json({ character: result.character });
}
