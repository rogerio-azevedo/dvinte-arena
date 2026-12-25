import {
  applyPlayerAction,
  expiredAooDecline,
  expiredDisabledTurn,
  expiredHellfireShieldDecline,
  expiredIdleTurn,
} from "@/lib/game/arena-session";
import { currentActor } from "@/lib/rules/combat/engine";
import { isArenaCampaignSandboxEnabled } from "@/lib/server/arena-sandbox/flag";
import { arenaPayload } from "@/lib/server/arena-payload";
import { authorizeArenaParticipant, loadArena, saveArena } from "@/lib/server/arenas";
import { getSessionUser } from "@/lib/server/session";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "Não autenticado" }, { status: 401 });
  const { id } = await context.params;
  let found = await loadArena(id);
  const access = await authorizeArenaParticipant(found, user.id, {
    mutate: false,
    surface: "arena_get",
  });
  if (!access.ok || !found) {
    return Response.json({ error: access.ok ? "Arena não encontrada" : access.error }, { status: access.ok ? 404 : access.status });
  }
  const canAutoAdvance =
    found.progressionPolicy !== "sandbox" || isArenaCampaignSandboxEnabled();
  const since = found.updatedAt.getTime();
  const now = Date.now();
  const declineShield = canAutoAdvance ? expiredHellfireShieldDecline(found.combat, since, now) : null;
  const decline = canAutoAdvance && !declineShield ? expiredAooDecline(found.combat, since, now) : null;
  const skip = canAutoAdvance && !declineShield && !decline ? expiredDisabledTurn(found.combat, since, now) : null;
  const idle = canAutoAdvance && !declineShield && !decline && !skip ? expiredIdleTurn(found.combat, since, now) : null;
  // Fixed server timeout skips an absent player's turn without playing for them.
  const pvpIdle = canAutoAdvance && found.mode === "pvp" && found.combat.status === "active" &&
    !found.combat.pendingAoo && !found.combat.pendingHellfireShield && now - since >= 90_000
    ? { type: "end-turn" as const, actorId: currentActor(found.combat).id } : null;
  const expired = declineShield ?? decline ?? skip ?? idle ?? pvpIdle;
  if (expired) {
    found.combat = applyPlayerAction(found.combat, expired, {
      autoMonsters: found.mode !== "pvp",
      revealHpInLog: found.mode === "pvp" ? () => false : undefined,
    });
    found.log.push(expired);
    const saved = await saveArena(found);
    found = saved.ok ? saved.arena : await loadArena(id);
    if (!found?.builds.some((build) => build.ownerId === user.id)) {
      return Response.json({ error: "Arena não encontrada" }, { status: 404 });
    }
  }
  return Response.json(arenaPayload(found, user.id), { headers: { "Cache-Control": "private, no-store" } });
}
