"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { refreshCharacters } from "@/lib/client/characters";
import type { TradeCommand } from "@/lib/client/trade";
import { isNewerArenaVersion } from "@/lib/game/arena-sync";
import { MAX_STAGE } from "@/lib/game/progression";
import { tradeForUser, type ArenaTrade } from "@/lib/game/trade";
import { ArenaClient } from "./ArenaClient";
import type { DamageTally } from "@/lib/game/damage-meter";
import type { CharacterBuild, CombatAction, CombatState, StageReward } from "@/lib/rules/types";

interface ArenaPayload {
  id: string;
  title: string;
  stage: number;
  builds: CharacterBuild[];
  combat: CombatState;
  version: number;
  you: string | null;
  reward?: StageReward | null;
  damageHistory?: DamageTally;
  trades?: ArenaTrade[];
}

export function MultiplayerArena({ arenaId }: { arenaId: string }) {
  const [data, setData] = useState<ArenaPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const acting = useRef(false);
  const version = useRef<number | null>(null);
  const hadTrade = useRef(false);

  const apply = useCallback((body: ArenaPayload) => {
    if (!isNewerArenaVersion(version.current, body.version)) return;
    version.current = body.version;
    setData(body);
    setError(null);
  }, []);

  const refresh = useCallback(async () => {
    const res = await fetch(`/api/arena/${arenaId}`, { cache: "no-store" });
    if (!res.ok) {
      setError("Arena não encontrada.");
      return;
    }
    apply(await res.json());
  }, [arenaId, apply]);

  useEffect(() => {
    if (!data || data.combat.status !== "party_won" || data.reward?.stage === data.stage) return;
    let cancelled = false;
    void (async () => {
      const res = await fetch(`/api/arena/${arenaId}/reward`, { method: "POST" });
      if (cancelled || !res.ok) return;
      apply(await res.json());
    })();
    return () => {
      cancelled = true;
    };
  }, [arenaId, apply, data]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const res = await fetch(`/api/arena/${arenaId}`, { cache: "no-store" });
      if (cancelled) return;
      if (!res.ok) {
        setError("Arena não encontrada.");
        return;
      }
      apply(await res.json());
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
  }, [arenaId, refresh, apply]);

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
        apply(await res.json());
      } finally {
        acting.current = false;
      }
    },
    [arenaId, refresh, apply],
  );

  async function onNextStage() {
    const res = await fetch(`/api/arena/${arenaId}/next`, { method: "POST" });
    if (res.ok) apply(await res.json());
  }

  const onTradeCommand = useCallback(
    async (command: TradeCommand) => {
      const res = await fetch(`/api/arena/${arenaId}/trade`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(command),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({ error: "Troca recusada" }));
        setNotice(body.error ?? "Troca recusada");
        await refresh();
        return;
      }
      setNotice(null);
      apply(await res.json());
    },
    [arenaId, refresh, apply],
  );

  useEffect(() => {
    const mine = Boolean(data?.you && tradeForUser(data.trades ?? [], data.you));
    if (hadTrade.current && !mine) void refreshCharacters();
    hadTrade.current = mine;
  }, [data]);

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
        damageHistory={data.damageHistory ?? {}}
        canControl={(actorId) => {
          const token = data.combat.combatants.find((c) => c.id === actorId);
          return Boolean(token && token.ownerId === data.you);
        }}
        busy={Boolean(
          data.combat.pendingAoo &&
            data.combat.combatants.find((c) => c.id === data.combat.pendingAoo?.reactorId)
              ?.ownerId !== data.you,
        )}
        reward={data.reward?.stage === data.stage ? data.reward : null}
        trades={data.trades ?? []}
        you={data.you}
        onTradeCommand={onTradeCommand}
        canEditBuild={(build) => build.ownerId === data.you}
        onBuildChange={(next) =>
          setData((current) =>
            current
              ? { ...current, builds: current.builds.map((build) => (build.id === next.id ? next : build)) }
              : current,
          )
        }
        onAction={onAction}
        onNextStage={data.stage < MAX_STAGE ? onNextStage : undefined}
      />
    </>
  );
}
