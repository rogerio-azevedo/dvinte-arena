import { rollLoot } from "@/lib/game/loot";
import { partyXpGain } from "@/lib/game/progression";
import { getCharacter } from "@/lib/server/characters";
import { persistProgress } from "@/lib/server/progress";
import { getSessionUser } from "@/lib/server/session";
import type { CharacterBuild, CombatState, StageReward } from "@/lib/rules/types";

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
  const roster: { requested: CharacterBuild; stored: CharacterBuild }[] = [];
  for (const requested of body.builds) {
    const stored = await getCharacter(requested.id, user.id);
    if (stored) roster.push({ requested, stored });
  }
  if (roster.length === 0) {
    return Response.json({ error: "Nenhum personagem desta conta" }, { status: 400 });
  }
  const monsters = body.combat.combatants.filter((combatant) => combatant.team === "monsters");
  const xpEach = partyXpGain(
    roster.map((entry) => entry.requested.level),
    monsters.map((monster) => monster.cr),
  );
  const seed = body.combat.seed ?? 1;
  const stage = body.stage;
  const rolled = roster.map((entry, index) => ({
    ...entry,
    loot: rollLoot({ build: entry.requested, stage, seed, index }),
  }));
  const awards = rolled
    .filter((entry) => entry.stored.xp === entry.requested.xp && entry.stored.level === entry.requested.level)
    .map((entry) => ({
      characterId: entry.stored.id,
      xpGain: xpEach,
      loot: entry.loot,
      usedItems: body.combat!.combatants.find((combatant) => combatant.id === entry.stored.id)?.usedItems ?? [],
      expectedXp: entry.requested.xp,
      expectedLevel: entry.requested.level,
    }));
  const saved = await persistProgress({ awards, stage, ownerId: user.id });
  const savedById = new Map(saved.map((build) => [build.id, build]));
  const builds = rolled.map((entry) => savedById.get(entry.stored.id) ?? entry.stored);
  const reward: StageReward = {
    stage,
    xpEach,
    items: Object.fromEntries(rolled.map((entry) => [entry.stored.id, entry.loot])),
  };
  return Response.json({ builds, reward });
}
