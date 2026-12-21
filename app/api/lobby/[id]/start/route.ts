import { startArenaCombat } from "@/lib/game/arena-session";
import { getSessionUser } from "@/lib/server/session";
import { getStore, newId, saveStore } from "@/lib/server/store";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "Não autenticado" }, { status: 401 });
  const { id } = await context.params;
  const store = await getStore();
  const lobby = store.lobbies.find((item) => item.id === id);
  if (!lobby) return Response.json({ error: "Lobby não encontrado" }, { status: 404 });
  if (lobby.hostId !== user.id) {
    return Response.json({ error: "Só o anfitrião começa a arena" }, { status: 403 });
  }
  const builds = lobby.playerIds
    .map((playerId) => {
      const characterId = lobby.characterIds[playerId];
      const build = store.characters.find((c) => c.id === characterId);
      return build ? { ...build, ownerId: playerId } : null;
    })
    .filter((item) => item !== null);
  if (builds.length === 0) {
    return Response.json({ error: "Cada jogador precisa de um personagem" }, { status: 400 });
  }
  const seed = Date.now() % 100000;
  const started = startArenaCombat({ builds, stage: 1, seed });
  const arena = {
    id: newId("arena"),
    mode: "multiplayer" as const,
    lobbyId: lobby.id,
    stage: 1,
    seed,
    builds,
    combat: started.combat,
    title: started.title,
    log: [],
  };
  store.arenas.push(arena);
  lobby.status = "running";
  lobby.arenaId = arena.id;
  await saveStore();
  return Response.json({ ...lobby, arenaId: arena.id, you: user.id });
}
