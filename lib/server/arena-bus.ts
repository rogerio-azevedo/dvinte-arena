type Listener = () => void;

const listeners = new Map<string, Set<Listener>>();

export function subscribeArena(arenaId: string, listener: Listener): () => void {
  const set = listeners.get(arenaId) ?? new Set();
  set.add(listener);
  listeners.set(arenaId, set);
  return () => {
    set.delete(listener);
  };
}

export function publishArena(arenaId: string): void {
  const set = listeners.get(arenaId);
  if (!set) return;
  for (const listener of set) listener();
}
