"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArenaClient } from "./ArenaClient";
import type { CharacterBuild, CombatAction, CombatState } from "@/lib/rules/types";

interface ArenaPayload {
  id: string;
  title: string;
  stage: number;
  builds: CharacterBuild[];
  combat: CombatState;
  you: string | null;
}

export function MultiplayerArena({ arenaId }: { arenaId: string }) {
  const [data, setData] = useState<ArenaPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const acting = useRef(false);

  const refresh = useCallback(async () => {
    const res = await fetch(`/api/arena/${arenaId}`, { cache: "no-store" });
    if (!res.ok) {
      setError("Arena não encontrada.");
      return;
    }
    setData(await res.json());
    setError(null);
  }, [arenaId]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const res = await fetch(`/api/arena/${arenaId}`, { cache: "no-store" });
      if (cancelled) return;
      if (!res.ok) {
        setError("Arena não encontrada.");
        return;
      }
      setData(await res.json());
    }
    void load();
    const source = new EventSource(`/api/arena/${arenaId}/stream`);
    source.onmessage = () => {
      void refresh();
    };
    const timer = window.setInterval(() => {
      void refresh();
    }, 2000);
    return () => {
      cancelled = true;
      source.close();
      window.clearInterval(timer);
    };
  }, [arenaId, refresh]);

  const onAction = useCallback(
    async (action: CombatAction) => {
      if (acting.current) return;
      acting.current = true;
      try {
        const res = await fetch(`/api/arena/${arenaId}/action`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(action),
        });
        if (!res.ok) {
          const body = await res.json().catch(() => ({ error: "Ação recusada" }));
          setNotice(body.error ?? "Ação recusada");
          await refresh();
          return;
        }
        setNotice(null);
        setData(await res.json());
      } finally {
        acting.current = false;
      }
    },
    [arenaId, refresh],
  );

  async function onNextStage() {
    const res = await fetch(`/api/arena/${arenaId}/next`, { method: "POST" });
    if (res.ok) setData(await res.json());
  }

  if (error && !data) return <p className="p-8 text-red-400">{error}</p>;
  if (!data) return <p className="p-8 text-[#b9a48a]">Sincronizando a arena...</p>;

  return (
    <>
      {notice && (
        <p className="pointer-events-none fixed left-1/2 top-14 z-50 -translate-x-1/2 rounded-full bg-[#1a120e]/90 px-4 py-2 text-sm text-[#e08a7a]">
          {notice}
        </p>
      )}
      <ArenaClient
        title={data.title}
        combat={data.combat}
        builds={data.builds}
        stage={data.stage}
        canControl={(actorId) => {
          const token = data.combat.combatants.find((c) => c.id === actorId);
          return Boolean(token && token.ownerId === data.you);
        }}
        busy={Boolean(
          data.combat.pendingAoo &&
            data.combat.combatants.find((c) => c.id === data.combat.pendingAoo?.reactorId)
              ?.ownerId !== data.you,
        )}
        onAction={onAction}
        onNextStage={onNextStage}
      />
    </>
  );
}
