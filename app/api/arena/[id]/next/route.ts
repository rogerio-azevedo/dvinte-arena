import {startArenaThrowingScope} from "@/lib/server/arena-sandbox/throwing";
import { db } from "@/lib/db/client";
import { startArenaCombat } from "@/lib/game/arena-session";
import { mergeTally, tallyDamage } from "@/lib/game/damage-meter";
import { MAX_STAGE } from "@/lib/game/progression";
import { sanitizeDragonshapeChargeLedger } from "@/lib/rules/armor-dragonshape/charges";
import { arenaPayload } from "@/lib/server/arena-payload";
import { advanceSandboxMajorCloakContext } from "@/lib/server/arena-sandbox/major-cloak";
import { resolveCompanionsForArenaParticipants } from "@/lib/server/arena-sandbox/resolver";
import { authorizeArenaParticipant, loadArena, saveArena } from "@/lib/server/arenas";
import { getCharactersByIds } from "@/lib/server/characters";
import { grantArenaReward } from "@/lib/server/rewards";
import { getSessionUser } from "@/lib/server/session";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getSessionUser(request);
  if (!user) return Response.json({ error: "Não autenticado" }, { status: 401 });
  const { id } = await context.params;
  const granted = await grantArenaReward(id, user.id);
  if (!granted.ok) return Response.json({ error: granted.error }, { status: granted.status });
  const found = await loadArena(id);
  const access = await authorizeArenaParticipant(found, user.id, {
    mutate: true,
    surface: "arena_next",
  });
  if (!access.ok || !found) {
    return Response.json(
      { error: access.ok ? "Arena não encontrada" : access.error },
      { status: access.ok ? 404 : access.status },
    );
  }
  // Em Arena Sandbox, NUNCA consultar a tabela permanente `character` para reidratar builds;
  // a etapa seguinte usa exclusivamente os snapshots temporários da instância.
  if (found.progressionPolicy !== "sandbox") {
    const stored = await getCharactersByIds(found.builds.map((build) => build.id));
    found.builds = found.builds.map((snapshot) => {
      const current = stored.find((build) => build.id === snapshot.id);
      const combatant = found.combat.combatants.find((c) => c.id === snapshot.id);
      const carriedCharges = sanitizeDragonshapeChargeLedger({
        ...(current?.armorDragonshapeCharges ?? {}),
        ...(snapshot.armorDragonshapeCharges ?? {}),
        ...(combatant?.armorDragonshapeCharges ?? {}),
      });
      return current
        ? {
            ...current,
            ownerId: snapshot.ownerId,
            ...(Object.keys(carriedCharges).length > 0
              ? { armorDragonshapeCharges: carriedCharges }
              : {}),
          }
        : snapshot;
    });
  }
  if (found.stage >= MAX_STAGE) {
    return Response.json(arenaPayload(found, user.id, "A arena terminou"));
  }
  found.damageHistory = mergeTally(
    found.damageHistory,
    tallyDamage(
      found.combat.log,
      found.builds.map((build) => build.id),
      found.combat.combatants,
    ),
  );
  found.stage += 1;
  found.seed = (found.seed + 17) % 100000;
  const companions = await resolveCompanionsForArenaParticipants(
    db,
    found.participants,
    found.progressionPolicy,
  );
  let roundItemContext: typeof found.combat.roundItemContext;
  try {
    roundItemContext = found.progressionPolicy === "sandbox" && found.mode === "multiplayer"
      ? advanceSandboxMajorCloakContext(found.combat.roundItemContext, found.id, found.stage)
      : undefined;
  } catch {
    return Response.json({ error: "Reserva diária do manto inválida; a etapa não foi alterada." }, { status: 409 });
  }
  const started = startArenaCombat({
    ...(roundItemContext ? { roundItemContext } : {}),
    builds: found.builds,
    previousWeaponCommandCombat:found.combat,
    companions,
    stage: found.stage,
    seed: found.seed,
    difficulty: found.combat.aiDifficulty,
    interactiveRolls: {
      enabled: true,
      defaultTimeoutMs: 10_000,
      nowMs: Date.now(),
    },
    dragonshapePersistence: found.combat.dragonshapePersistence ?? {
      context: found.progressionPolicy === "sandbox" ? "arena-sandbox" : "arena-persistent",
      persistsInstanceDailyLedger: true,
      hasAuthoritativeGameClock: true,
      hasAuthoritativeRestEpoch: true,
      enforcesRevisionCas: found.progressionPolicy !== "sandbox",
      writesGlobalEconomy: false,
      isIsolatedSandbox: found.progressionPolicy === "sandbox",
    },
    dragonshapeClock: {
      restEpoch: found.combat.dragonshapeClock?.restEpoch ?? 1,
      day: found.combat.dragonshapeClock?.day ?? 1,
      elapsedSeconds:
        (found.combat.dragonshapeClock?.elapsedSeconds ?? 0) +
        Math.max(1, found.combat.round) * 6,
    },
  });
  found.combat = startArenaThrowingScope(found,started.combat,found.combat);
  found.title = started.title;
  found.log = [];
  found.trades = [];
  const saved = await saveArena(found);
  if (!saved.ok) {
    return Response.json({ error: "A arena mudou, recarregue" }, { status: 409 });
  }
  return Response.json(arenaPayload(saved.arena, user.id));
}
