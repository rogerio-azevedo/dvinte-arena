"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { refreshCharacters } from "@/lib/client/characters";
import type { TradeCommand } from "@/lib/client/trade";
import { OnlinePresentationCursor } from "@/lib/game/online-presentation";
import { MAX_STAGE } from "@/lib/game/progression";
import { tradeForUser, type ArenaTrade } from "@/lib/game/trade";
import { ArenaClient } from "./ArenaClient";
import type { DamageTally } from "@/lib/game/damage-meter";
import type { CharacterBuild, CombatAction, CombatState, StageReward } from "@/lib/rules/types";

interface ArenaPayload {
  id: string;
  title: string;
  mode?: "pvp" | "multiplayer" | "hotseat";
  lobbyId?: string;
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
  const router = useRouter();
  const [room, setRoom] = useState<{ code: string; hostId: string; arenaId?: string } | null>(null);
  const [data, setData] = useState<ArenaPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const acting = useRef(false);
  const presentation = useRef(new OnlinePresentationCursor());
  const [presentationEpoch, setPresentationEpoch] = useState(0);
  const hadTrade = useRef(false);

  const apply = useCallback((body: ArenaPayload) => {
    const next = presentation.current.accept(body.version, document.hidden);
    if (!next.apply) return;
    setPresentationEpoch(next.epoch);
    setData(body);
    setError(null);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch(`/api/arena/${arenaId}`, { cache: "no-store" });
      if (!res.ok) {
        presentation.current.suspend();
        setError("Arena não encontrada.");
        return;
      }
      apply(await res.json());
    } catch {
      presentation.current.suspend();
      setError("Sincronização interrompida. Tentando reconectar…");
    }
  }, [arenaId, apply]);

  useEffect(() => {
    if (!data || data.mode === "pvp" || data.combat.status !== "party_won" || data.reward?.stage === data.stage) return;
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
    const suspend = () => presentation.current.suspend();
    const resume = () => {
      if (document.hidden) suspend();
      else { suspend(); void refresh(); }
    };
    const initial = window.setTimeout(() => { void refresh(); }, 0);
    const source = new EventSource(`/api/arena/${arenaId}/stream`);
    source.onmessage = () => { void refresh(); };
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("online", resume);
    window.addEventListener("offline", suspend);
    const timer = window.setInterval(() => { void refresh(); }, 2000);
    return () => {
      suspend();
      source.close();
      window.clearTimeout(initial);
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("online", resume);
      window.removeEventListener("offline", suspend);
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

  const finishedLobbyId = data?.mode === "pvp" && data.combat.status !== "active" ? data.lobbyId : undefined;
  useEffect(() => {
    if (!finishedLobbyId) return;
    let alive = true;
    async function update() {
      const res = await fetch(`/api/lobby/${finishedLobbyId}`, { cache: "no-store" });
      if (res.ok && alive) setRoom(await res.json());
    }
    void update().catch(() => {});
    const timer = window.setInterval(() => { void update().catch(() => {}); }, 2500);
    return () => { alive = false; window.clearInterval(timer); };
  }, [finishedLobbyId]);

  async function rematch() {
    const res = await fetch(`/api/lobby/${finishedLobbyId}/rematch`, { method: "POST" }).catch(() => null);
    if (!res?.ok) { setError("Não foi possível abrir a revanche. Tente novamente."); return; }
    const next = await res.json();
    router.push(`/lobby/${next.code}`);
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
        key={`${arenaId}:${data.stage}:${data.combat.seed}:${presentationEpoch}`}
        skipInitialPlayback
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
        onNextStage={data.mode !== "pvp" && data.stage < MAX_STAGE ? onNextStage : undefined}
        renderEndOverlay={data.mode === "pvp" ? ({ combat, presenting }) => combat.status === "active" || presenting ? null : (
          <section className="absolute inset-x-0 top-12 z-30 mx-auto w-fit rounded-2xl border border-[#75583e] bg-[#140f0c] p-5 text-center">
            <h2 className="text-xl text-[#d4a054]">Vitória do time {combat.status === "party_won" ? "Azul" : "Vermelho"}!</h2>
            <p className="mt-2 text-sm">PvP não concede XP, ouro ou itens.</p>
            {room?.arenaId === arenaId && room?.hostId === data.you && <button className="mt-3 rounded border px-3 py-2" onClick={() => void rematch()}>Abrir revanche na mesma sala</button>}
            {room && room.arenaId !== arenaId && <a className="mt-3 block underline" href={`/lobby/${room.code}`}>Voltar à mesma sala</a>}
            {room?.arenaId === arenaId && room?.hostId !== data.you && <p className="mt-3">Aguardando o anfitrião abrir uma revanche.</p>}
            {error && <p role="alert">{error}</p>}
          </section>
        ) : undefined}
      />
    </>
  );
}
