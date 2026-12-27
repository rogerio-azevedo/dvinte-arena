"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { changeSandboxArenaEquipment } from "@/lib/client/arena-sandbox";
import { refreshCharacters } from "@/lib/client/characters";
import type { TradeCommand } from "@/lib/client/trade";
import { arenaDifficultyLabel } from "@/lib/game/arena-difficulty";
import {
  SANDBOX_END_NOTICE,
  type ArenaProgressionPolicy,
} from "@/lib/game/arena-sandbox";
import { OnlinePresentationCursor } from "@/lib/game/online-presentation";
import { MAX_STAGE } from "@/lib/game/progression";
import { tradeForUser, type ArenaTrade } from "@/lib/game/trade";
import { LOBBY_HEARTBEAT_MS } from "@/lib/server/lobby-presence";
import { ArenaClient } from "./ArenaClient";
import type { DamageTally } from "@/lib/game/damage-meter";
import type { DiceCustomization } from "@/lib/dice3d/styles";
import type { CharacterBuild, CombatAction, CombatState, StageReward } from "@/lib/rules/types";

const activeArenaMounts = new Map<string, number>();
const pendingOfflineTimers = new Map<string, number>();

function postArenaPresence(lobbyId: string, active: boolean, keepalive = false) {
  return fetch(`/api/lobby/${lobbyId}/presence`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ active }),
    cache: "no-store",
    keepalive,
  }).catch(() => undefined);
}

interface ArenaPayload {
  id: string;
  title: string;
  mode?: "pvp" | "multiplayer" | "hotseat";
  progressionPolicy?: ArenaProgressionPolicy;
  sandbox?: boolean;
  lobbyId?: string;
  stage: number;
  builds: CharacterBuild[];
  combat: CombatState;
  currentActorHidden?: boolean;
  version: number;
  serverNowMs?: number;
  you: string | null;
  reward?: StageReward | null;
  damageHistory?: DamageTally;
  trades?: ArenaTrade[];
  diceStyles?: Record<string, DiceCustomization>;
}

function stableArenaActionIntentKey(action: CombatAction): string {
  const rest: Record<string, unknown> = { ...action };
  delete rest.actionId;
  const sortVal = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(sortVal);
    if (v && typeof v === "object") {
      const out: Record<string, unknown> = {};
      for (const k of Object.keys(v as Record<string, unknown>).sort()) {
        const val = (v as Record<string, unknown>)[k];
        if (val !== undefined) out[k] = sortVal(val);
      }
      return out;
    }
    return v;
  };
  return JSON.stringify(sortVal(rest));
}

function generateStableArenaActionId(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return `arena-${globalThis.crypto.randomUUID()}`;
  }
  return `arena-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function MultiplayerArena({ arenaId }: { arenaId: string }) {
  const router = useRouter();
  const [room, setRoom] = useState<{ code: string; hostId: string; arenaId?: string } | null>(null);
  const [data, setData] = useState<ArenaPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const acting = useRef(false);
  const dataVersionRef = useRef<number>(0);
  const pendingActionKeyRef = useRef<{ intentKey: string; actionId: string } | null>(null);
  const presentation = useRef(new OnlinePresentationCursor());
  const [presentationEpoch, setPresentationEpoch] = useState(0);
  const hadTrade = useRef(false);
  const exitingRef = useRef(false);
  const pingPresenceRef = useRef<(force?: boolean) => void>(() => {});

  const apply = useCallback((body: ArenaPayload) => {
    const next = presentation.current.accept(body.version, document.hidden);
    if (!next.apply) return;
    if (body.version !== dataVersionRef.current) {
      dataVersionRef.current = body.version;
      pendingActionKeyRef.current = null;
    }
    setPresentationEpoch(next.epoch);
    setData(body);
    setError(null);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch(`/api/arena/${arenaId}`, { cache: "no-store" });
      if (!res.ok) {
        presentation.current.suspend();
        const errBody = (await res.json().catch(() => ({}))) as { error?: string };
        if (res.status === 404) {
          setData(null);
          setError("Esta arena foi encerrada ou excluída.");
        } else if (res.status === 403 || res.status === 503) {
          setData(null);
          setError(errBody.error ?? "Acesso à arena indisponível.");
        } else {
          setError(errBody.error ?? "Arena não encontrada.");
        }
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
    source.addEventListener?.("presence", () => {
      pingPresenceRef.current(false);
    });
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
        const isRollResolve =
          action.type === "resolve-roll" || action.type === "resolve-rolls-batch";
        let payloadAction = action;
        if (!isRollResolve && !action.actionId) {
          const intentKey = `${dataVersionRef.current}|${stableArenaActionIntentKey(action)}`;
          const reused =
            pendingActionKeyRef.current?.intentKey === intentKey
              ? pendingActionKeyRef.current.actionId
              : generateStableArenaActionId();
          pendingActionKeyRef.current = { intentKey, actionId: reused };
          payloadAction = { ...action, actionId: reused };
        }
        const res = await fetch(`/api/arena/${arenaId}/action`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payloadAction),
        });
        if (!res.ok) {
          const body = await res.json().catch(() => ({ error: "Ação recusada" }));
          setNotice(body.error ?? "Ação recusada");
          await refresh();
          return;
        }
        pendingActionKeyRef.current = null;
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
    if (res.ok) {
      setNotice(null);
      apply(await res.json());
    } else {
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      setNotice(body.error ?? "Não foi possível avançar para a próxima etapa.");
    }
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
    if (data?.progressionPolicy === "sandbox" || data?.sandbox) return;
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

  const presenceLobbyId = data?.lobbyId;
  useEffect(() => {
    if (!presenceLobbyId) return;
    exitingRef.current = false;
    const pendingTimer = pendingOfflineTimers.get(presenceLobbyId);
    if (pendingTimer !== undefined) {
      window.clearTimeout(pendingTimer);
      pendingOfflineTimers.delete(presenceLobbyId);
    }
    activeArenaMounts.set(
      presenceLobbyId,
      (activeArenaMounts.get(presenceLobbyId) ?? 0) + 1,
    );
    let lastPing = 0;
    const ping = (force = false) => {
      if (exitingRef.current) return;
      const now = Date.now();
      if (!force && now - lastPing < LOBBY_HEARTBEAT_MS) return;
      lastPing = now;
      void postArenaPresence(presenceLobbyId, true);
    };
    pingPresenceRef.current = ping;
    ping(true);
    const timer = window.setInterval(() => {
      if (!document.hidden) ping(false);
    }, LOBBY_HEARTBEAT_MS);
    const onVisible = () => {
      if (!document.hidden) ping(true);
    };
    const onOnline = () => ping(true);
    const onPageHide = () => {
      if (exitingRef.current) return;
      exitingRef.current = true;
      void postArenaPresence(presenceLobbyId, false, true);
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onOnline);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      pingPresenceRef.current = () => {};
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("pagehide", onPageHide);
      const nextCount = Math.max(
        0,
        (activeArenaMounts.get(presenceLobbyId) ?? 1) - 1,
      );
      if (nextCount === 0) activeArenaMounts.delete(presenceLobbyId);
      else activeArenaMounts.set(presenceLobbyId, nextCount);
      if (nextCount === 0 && !exitingRef.current) {
        const offlineTimer = window.setTimeout(() => {
          pendingOfflineTimers.delete(presenceLobbyId);
          if ((activeArenaMounts.get(presenceLobbyId) ?? 0) === 0 && !exitingRef.current) {
            void postArenaPresence(presenceLobbyId, false, true);
          }
        }, 100);
        pendingOfflineTimers.set(presenceLobbyId, offlineTimer);
      }
    };
  }, [presenceLobbyId]);

  const leaveArena = useCallback(async () => {
    if (exitingRef.current) return;
    exitingRef.current = true;
    const lobbyId = data?.lobbyId;
    if (lobbyId) {
      const pendingTimer = pendingOfflineTimers.get(lobbyId);
      if (pendingTimer !== undefined) {
        window.clearTimeout(pendingTimer);
        pendingOfflineTimers.delete(lobbyId);
      }
      await Promise.race([
        postArenaPresence(lobbyId, false, true),
        new Promise((resolve) => window.setTimeout(resolve, 1500)),
      ]);
    }
    router.push("/lobby");
  }, [data?.lobbyId, router]);

  async function rematch() {
    const res = await fetch(`/api/lobby/${finishedLobbyId}/rematch`, { method: "POST" }).catch(() => null);
    if (!res?.ok) { setError("Não foi possível abrir a revanche. Tente novamente."); return; }
    const next = await res.json();
    exitingRef.current = true;
    router.push(`/lobby/${next.code}`);
  }

  if (error && !data) {
    return (
      <main className="mx-auto max-w-lg px-6 py-16">
        <h1 className="text-2xl text-[#d4a054]">Arena indisponível</h1>
        <p role="alert" className="mt-3 text-sm text-red-400">{error}</p>
        <Link href="/lobby" className="mt-6 inline-block text-sm text-[#d4a054] underline">
          Voltar ao lobby
        </Link>
      </main>
    );
  }
  if (!data) return <p className="p-8 text-[#b9a48a]">Sincronizando a arena...</p>;

  const isSandbox = data.progressionPolicy === "sandbox" || Boolean(data.sandbox);
  const difficultyBadge =
    data.mode === "pvp"
      ? undefined
      : arenaDifficultyLabel(data.combat.aiDifficulty);
  const shellBadge = isSandbox
    ? difficultyBadge
      ? `Arena Sandbox · ${difficultyBadge}`
      : "Arena Sandbox"
    : difficultyBadge;

  return (
    <>
      {notice && (
        <p className="pointer-events-none fixed left-1/2 top-14 z-50 -translate-x-1/2 rounded-full bg-[#1a120e]/90 px-4 py-2 text-sm text-[#e08a7a]">
          {notice}
        </p>
      )}
      <ArenaClient
        key={`${arenaId}:${data.stage}`}
        sheetContext={
          data.mode === "pvp"
            ? "arena-pvp"
            : data.mode === "multiplayer"
              ? "arena-coop"
              : "arena-pve"
        }
        sheetRevision={String(data.version)}
        skipInitialPlayback
        presentationEpoch={presentationEpoch}
        title={data.title}
        combat={data.combat}
        currentActorHidden={Boolean(data.currentActorHidden)}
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
        sandbox={isSandbox}
        trades={isSandbox ? [] : (data.trades ?? [])}
        you={data.you}
        diceStylesByUserId={data.diceStyles}
        onTradeCommand={isSandbox ? undefined : onTradeCommand}
        canEditBuild={(build) => build.ownerId === data.you && data.mode !== "pvp"}
        onSandboxEquipment={
          isSandbox && data.mode !== "pvp"
            ? (_buildId, cmd) => changeSandboxArenaEquipment(arenaId, cmd)
            : undefined
        }
        onBuildChange={(next) =>
          setData((current) =>
            current
              ? { ...current, builds: current.builds.map((build) => (build.id === next.id ? next : build)) }
              : current,
          )
        }
        onAction={onAction}
        serverNowMs={data.serverNowMs ?? null}
        onExpirePendingRolls={() => void refresh()}
        onReturn={() => void leaveArena()}
        accessibleTargets
        shell={{
          exitLabel: "Sair",
          onExit: () => void leaveArena(),
          stageLabel:
            data.mode === "pvp" ? "PvP" : `Etapa ${data.stage}/${MAX_STAGE}`,
          badge: shellBadge,
        }}
        onNextStage={data.mode !== "pvp" && data.stage < MAX_STAGE ? onNextStage : undefined}
        renderEndOverlay={data.mode === "pvp" ? ({ combat, presenting }) => combat.status === "active" || presenting ? null : (
          <section className="absolute inset-x-0 top-12 z-30 mx-auto w-fit max-w-md rounded-2xl border border-[#75583e] bg-[#140f0c] p-5 text-center">
            <h2 className="text-xl text-[#d4a054]">Vitória do time {combat.status === "party_won" ? "Azul" : "Vermelho"}!</h2>
            <p className="mt-2 text-sm">PvP não concede XP, ouro ou itens.</p>
            {isSandbox && (
              <p className="mt-2 rounded-lg border border-amber-500/30 bg-amber-950/35 px-3 py-1.5 text-xs text-amber-100">
                Arena Sandbox · {SANDBOX_END_NOTICE}
              </p>
            )}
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
