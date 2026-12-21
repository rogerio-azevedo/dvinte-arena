import { settleVictory } from "@/lib/game/arena-session";
import { persistProgress } from "@/lib/server/progress";
import { getSessionUser } from "@/lib/server/session";
import type { CharacterBuild, CombatState } from "@/lib/rules/types";

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "Não autenticado" }, { status: 401 });
  const body = (await request.json()) as {
    builds?: CharacterBuild[];
    combat?: CombatState;
    stage?: number;
  };
  if (!body.builds || !body.combat || !body.stage) {
    return Response.json({ error: "Dados incompletos" }, { status: 400 });
  }
  if (body.combat.status !== "party_won") {
    return Response.json({ error: "A etapa ainda não foi vencida" }, { status: 400 });
  }
  const updated = settleVictory(body.builds, body.combat).map((build) => ({
    ...build,
    ownerId: user.id,
  }));
  await persistProgress({
    before: body.builds,
    after: updated,
    stage: body.stage,
    ownerId: user.id,
  });
  return Response.json({ builds: updated });
}
