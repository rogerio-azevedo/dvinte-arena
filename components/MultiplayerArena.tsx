"use client";

import { useEffect, useState } from "react";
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

  useEffect(() => {
    let cancelled = false;
    async function refresh() {
      const res = await fetch(`/api/arena/${arenaId}`, { cache: "no-store" });
      if (cancelled) return;
      if (!res.ok) {
        setError("Arena não encontrada.");
        return;
      }
      setData(await res.json());
    }
    void refresh();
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
  }, [arenaId]);

  async function onAction(action: CombatAction) {
    const res = await fetch(`/api/arena/${arenaId}/action`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(action),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({ error: "Ação recusada" }));
      setError(body.error ?? "Ação recusada");
      if (res.status === 409) {
        const fresh = await fetch(`/api/arena/${arenaId}`, { cache: "no-store" });
        if (fresh.ok) setData(await fresh.json());
      }
      return;
    }
    setData(await res.json());
  }

  async function onNextStage() {
    const res = await fetch(`/api/arena/${arenaId}/next`, { method: "POST" });
    if (res.ok) setData(await res.json());
  }

  if (error) return <p className="p-8 text-red-400">{error}</p>;
  if (!data) return <p className="p-8 text-[#b9a48a]">Sincronizando a arena...</p>;

  return (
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
  );
}
