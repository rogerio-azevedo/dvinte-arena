import { startArenaCombat } from "@/lib/game/arena-session";
import { createArena } from "@/lib/server/arenas";
import { getCharactersByIds } from "@/lib/server/characters";
import { newId } from "@/lib/server/ids";
import { canStartLobby, LOBBY_COUNTDOWN_MS, normalizeLobby } from "@/lib/server/lobby-rules";
import { loadLobby, lobbyViewFor, saveLobby } from "@/lib/server/lobbies";
import { getSessionUser } from "@/lib/server/session";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "Não autenticado" }, { status: 401 });
  const { id } = await context.params;
  const lobby = await loadLobby(id);
  if (!lobby) return Response.json({ error: "Lobby não encontrado" }, { status: 404 });
  normalizeLobby(lobby);
  if (lobby.status === "running" && lobby.arenaId) {
    return Response.json(await lobbyViewFor(lobby, user.id));
  }
  const allowed = canStartLobby(lobby, user.id);
  if (!allowed.ok) return Response.json({ error: allowed.error }, { status: allowed.status });
  const stored = await getCharactersByIds(Object.values(lobby.characterIds));
  const builds = lobby.playerIds
    .map((playerId) => {
      const characterId = lobby.characterIds[playerId];
      const build = stored.find((item) => item.id === characterId);
      return build ? { ...build, ownerId: playerId } : null;
    })
    .filter((item) => item !== null);
  if (builds.length !== lobby.playerIds.length) {
    return Response.json({ error: "Cada jogador precisa de um personagem" }, { status: 400 });
  }
  const seed = Date.now() % 100000;
  const started = startArenaCombat({ builds, stage: 1, seed });
  const arena = await createArena({
    id: newId("arena"),
    lobbyId: lobby.id,
    stage: 1,
    seed,
    title: started.title,
    builds,
    combat: started.combat,
  });
  lobby.status = "running";
  lobby.arenaId = arena.id;
  lobby.startsAt = Date.now() + LOBBY_COUNTDOWN_MS;
  const saved = await saveLobby(lobby);
  return Response.json(await lobbyViewFor(saved, user.id));
}
