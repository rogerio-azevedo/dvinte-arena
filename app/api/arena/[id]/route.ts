import { applyPlayerAction, expiredAooDecline, expiredDisabledTurn, expiredIdleTurn } from "@/lib/game/arena-session";
import { currentActor } from "@/lib/rules/combat/engine";
import { arenaPayload } from "@/lib/server/arena-payload";
import { loadArena, saveArena } from "@/lib/server/arenas";
import { getSessionUser } from "@/lib/server/session";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "Não autenticado" }, { status: 401 });
  const { id } = await context.params;
  let found = await loadArena(id);
  if (!found?.builds.some(build => build.ownerId === user.id)) return Response.json({ error: "Arena não encontrada" }, { status: 404 });
  const since = found.updatedAt.getTime();
  const now = Date.now();
  const decline = expiredAooDecline(found.combat, since, now);
  const skip = decline ? null : expiredDisabledTurn(found.combat, since, now);
  const idle = decline || skip ? null : expiredIdleTurn(found.combat, since, now);
  // Fixed server timeout skips an absent player's turn without playing for them.
  const pvpIdle = found.mode === "pvp" && found.combat.status === "active" &&
    !found.combat.pendingAoo && now - since >= 90_000
    ? { type: "end-turn" as const, actorId: currentActor(found.combat).id } : null;
  const expired = decline ?? skip ?? idle ?? pvpIdle;
  if (expired) {
    found.combat = applyPlayerAction(found.combat, expired, {
      autoMonsters: found.mode !== "pvp",
      revealHpInLog: found.mode === "pvp" ? () => false : undefined,
    });
    found.log.push(expired);
    const saved = await saveArena(found);
    found = saved.ok ? saved.arena : await loadArena(id);
    if (!found?.builds.some(build => build.ownerId === user.id)) return Response.json({ error: "Arena não encontrada" }, { status: 404 });
  }
  return Response.json(arenaPayload(found, user.id), { headers: { "Cache-Control": "private, no-store" } });
}
