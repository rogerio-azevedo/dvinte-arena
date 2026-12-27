import { persistentRewardMonsters, persistentRewardRecipients } from "@/lib/rules/spells/p3b-summoning/state-projection";
import { inArray } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { gmHero } from "@/lib/db/schema";
import { isSandboxInstanceId } from "@/lib/game/arena-sandbox";
import { rollLoot } from "@/lib/game/loot";
import { partyXpGain } from "@/lib/game/progression";
import { buildContainsSandboxArtifacts } from "@/lib/server/arena-sandbox/snapshot";
import { logArenaSandboxEvent } from "@/lib/server/arena-sandbox/telemetry";
import { getCharacter } from "@/lib/server/characters";
import { persistProgress } from "@/lib/server/progress";
import { getSessionUser } from "@/lib/server/session";
import type { CharacterBuild, CombatState, StageReward } from "@/lib/rules/types";

export async function POST(request: Request) {
  const user = await getSessionUser(request);
  if (!user) return Response.json({ error: "Não autenticado" }, { status: 401 });
  const body = (await request.json()) as {
    builds?: CharacterBuild[];
    combat?: CombatState;
    stage?: number;
    progressionPolicy?: unknown;
    sandbox?: unknown;
  };
  if (!body.builds || !body.combat || !body.stage) {
    return Response.json({ error: "Dados incompletos" }, { status: 400 });
  }
  if (
    body.sandbox === true ||
    body.progressionPolicy === "sandbox" ||
    body.builds.some(
      (build) =>
        isSandboxInstanceId(build.id) ||
        build.id.startsWith("comp_") ||
        buildContainsSandboxArtifacts(build),
    )
  ) {
    logArenaSandboxEvent({
      event: "cross_context_write_blocked",
      surface: "arena_local_settle",
      reason: "sandbox_payload_rejected",
      policy: "sandbox",
    });
    return Response.json(
      {
        error:
          "Treino local em Arena Sandbox não grava progresso permanente.",
      },
      { status: 403 },
    );
  }
  // Rejeita qualquer grupo que inclua ID pertencente a gm_hero (sala mista falha fechada!)
  const requestedIds = body.builds
    .map((build) => build.id)
    .filter((id): id is string => typeof id === "string" && id.length > 0);
  if (requestedIds.length > 0) {
    const campaignMatches = await db
      .select({ id: gmHero.id })
      .from(gmHero)
      .where(inArray(gmHero.id, requestedIds));
    if (campaignMatches.length > 0) {
      logArenaSandboxEvent({
        event: "cross_context_write_blocked",
        surface: "arena_local_settle",
        reason: "gm_hero_id_in_local_settle_rejected",
        policy: "sandbox",
      });
      return Response.json(
        {
          error:
            "Personagens de campanha não podem gravar progresso permanente pela Arena local.",
        },
        { status: 403 },
      );
    }
  }
  if (body.combat.status !== "party_won") {
    return Response.json({ error: "A etapa ainda não foi vencida" }, { status: 400 });
  }
  const roster: { requested: CharacterBuild; stored: CharacterBuild }[] = [];
  for (const requested of persistentRewardRecipients(body.combat, body.builds)) {
    const stored = await getCharacter(requested.id, user.id);
    if (stored) roster.push({ requested, stored });
  }
  if (roster.length === 0) {
    return Response.json({ error: "Nenhum personagem desta conta" }, { status: 400 });
  }
  const monsters = persistentRewardMonsters(body.combat);
  if (body.combat.temporarySummonsHost && monsters.length === 0) {
    return Response.json({ error: "Nenhum adversário elegível para recompensa." }, { status: 409 });
  }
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
