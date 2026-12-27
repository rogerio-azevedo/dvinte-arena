"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CharacterAvatar } from "@/components/CharacterAvatar";
import {
  DEFAULT_INTERACTIVE_ROLL_TIMEOUT_MS,
  type InitiativeRollEntry,
  type InteractiveRollsState,
  type PendingRollRequest,
} from "@/lib/rules/interactive-rolls";
import type { GmPendingCheckRequest } from "@/lib/game/gm-campaign/types";

export interface GmRollTimerControlAction {
  action: "pause" | "resume" | "extend" | "set-mode";
  extraMs?: number;
  mode?: "timed-10s" | "narrative-no-deadline";
}

export interface InteractiveRollPromptProps {
  /** Estado completo de rolagens interativas de combate (iniciativa, morrendo d%, saves, opostos, perícias). */
  interactiveRolls?: InteractiveRollsState | null;
  /** Lista avulsa de pedidos pendentes (ex.: armadilhas da exploração de História). */
  standalonePending?: PendingRollRequest[];
  /** Pedidos recém-resolvidos para exibir feedback de fallback automático e resultado. */
  standaloneRecentResolved?: PendingRollRequest[];
  /** Timestamp do servidor para sincronizar a barra de 10s contra skew de relógio. */
  serverNowMs?: number | null;
  /** Determina se o usuário atual pode clicar para resolver o pedido informado. */
  canResolveRequest: (req: PendingRollRequest) => boolean;
  /** Dispara resolução canônica de uma rolagem específica. */
  onResolveRoll: (req: PendingRollRequest) => void | Promise<unknown>;
  /** Dispara resolução canônica em lote ("Rolar todos os meus") revelando cada dado. */
  onResolveBatch?: (reqs: PendingRollRequest[]) => void | Promise<unknown>;
  /** Chamado quando o prazo de alguma rolagem pendente expira no cliente (para acionar fallback canônico/refresh). */
  onTimeoutCheck?: () => void | Promise<unknown>;
  /** Desabilita botões enquanto uma requisição está em andamento. */
  busy?: boolean;
  /** Layout mobile compacto (<= 390px / phone). */
  phone?: boolean;
  /** Habilita controles exclusivos do Mestre (pausar, retomar, +10s, modo narrativo). */
  isGm?: boolean;
  onGmRollControl?: (control: GmRollTimerControlAction) => void | Promise<unknown>;
  /** Em Mesa GM, indica que a rolagem pertence a PC ausente com lease `game_ai` ativa. */
  canResolveByAiLease?: (req: PendingRollRequest) => boolean;
  /** Em Mesa GM, dispara resolução canônica delegada via IA local (`ai_step_action`). */
  onResolveByAiLease?: (req: PendingRollRequest) => void | Promise<unknown>;
  /** Para o dono do PC, retorna a lease temporária ativa que precisa ser retomada antes de rolar. */
  reclaimLeaseForRequest?: (req: PendingRollRequest) => { leaseId: string; controllerLabel: string } | null;
  /** Dispara retomada explícita da lease temporária pelo dono do personagem. */
  onReclaimLease?: (leaseId: string) => void | Promise<unknown>;
  /** Desativa atalhos de teclado quando algum modal (ex.: ficha) está sobreposto. */
  hotkeysEnabled?: boolean;
}

function formatBonus(bonus: number): string {
  return bonus >= 0 ? `+${bonus}` : `${bonus}`;
}

function formatSeconds(ms: number): string {
  const clamped = Math.max(0, ms);
  return `${(clamped / 1000).toFixed(1)}s`;
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

function rollAccentStyles(kind: PendingRollRequest["kind"]): {
  border: string;
  badgeBg: string;
  badgeText: string;
  ctaBg: string;
  barColor: string;
  kindLabel: string;
} {
  switch (kind) {
    case "dying-stabilize":
      return {
        border: "border-rose-500/80",
        badgeBg: "bg-rose-950/90 border-rose-500/50",
        badgeText: "text-rose-200",
        ctaBg: "bg-rose-700 hover:bg-rose-600 text-white",
        barColor: "bg-rose-500",
        kindLabel: "Estabilização · D&D 3.5 (d%)",
      };
    case "initiative":
      return {
        border: "border-[#d4a054]/85",
        badgeBg: "bg-[#2b1e12] border-[#d4a054]/45",
        badgeText: "text-[#f5cf82]",
        ctaBg: "bg-[#c88a2e] hover:bg-[#dc9b3b] text-[#170f0a]",
        barColor: "bg-[#d4a054]",
        kindLabel: "Iniciativa · d20",
      };
    case "opposed":
      return {
        border: "border-amber-500/80",
        badgeBg: "bg-amber-950/85 border-amber-500/50",
        badgeText: "text-amber-200",
        ctaBg: "bg-amber-600 hover:bg-amber-500 text-[#170f0a]",
        barColor: "bg-amber-400",
        kindLabel: "Teste Oposto · d20",
      };
    case "save":
      return {
        border: "border-sky-500/80",
        badgeBg: "bg-sky-950/85 border-sky-500/50",
        badgeText: "text-sky-200",
        ctaBg: "bg-sky-600 hover:bg-sky-500 text-white",
        barColor: "bg-sky-400",
        kindLabel: "Teste de Resistência · d20",
      };
    case "concentration":
      return {
        border: "border-violet-500/80",
        badgeBg: "bg-violet-950/85 border-violet-500/50",
        badgeText: "text-violet-200",
        ctaBg: "bg-violet-600 hover:bg-violet-500 text-white",
        barColor: "bg-violet-400",
        kindLabel: "Concentração · d20",
      };
    case "spell-resistance":
      return {
        border: "border-indigo-500/80",
        badgeBg: "bg-indigo-950/85 border-indigo-500/50",
        badgeText: "text-indigo-200",
        ctaBg: "bg-indigo-600 hover:bg-indigo-500 text-white",
        barColor: "bg-indigo-400",
        kindLabel: "Resistência à Magia · d20",
      };
    default:
      return {
        border: "border-emerald-500/80",
        badgeBg: "bg-emerald-950/85 border-emerald-500/50",
        badgeText: "text-emerald-200",
        ctaBg: "bg-emerald-600 hover:bg-emerald-500 text-white",
        barColor: "bg-emerald-400",
        kindLabel: "Teste de Perícia · d20",
      };
  }
}

function readEpochMs(): number {
  return Date.now();
}

function useSyncedClock(
  serverNowMs: number | null | undefined,
  active: boolean,
): number {
  const offsetRef = useRef<number>(0);
  const [nowMs, setNowMs] = useState<number>(() =>
    typeof serverNowMs === "number" && Number.isFinite(serverNowMs)
      ? serverNowMs
      : readEpochMs(),
  );

  useEffect(() => {
    if (typeof serverNowMs === "number" && Number.isFinite(serverNowMs)) {
      offsetRef.current = serverNowMs - readEpochMs();
    }
  }, [serverNowMs]);

  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => {
      setNowMs(readEpochMs() + offsetRef.current);
    }, 100);
    return () => window.clearInterval(timer);
  }, [active]);

  return nowMs;
}

function CountdownBar({
  leftMs,
  totalMs,
  paused,
  narrativeNoDeadline,
  waitingAvailability,
  barColor,
}: {
  leftMs: number | null;
  totalMs: number;
  paused: boolean;
  narrativeNoDeadline: boolean;
  waitingAvailability: boolean;
  barColor: string;
}) {
  if (narrativeNoDeadline) {
    return (
      <div
        data-testid="roll-timer-status"
        className="flex items-center justify-between gap-2 rounded-lg border border-[#d4a054]/25 bg-[#120d0a]/85 px-2.5 py-1.5 text-[11px] text-[#e6d7be]"
      >
        <span>Modo narrativo · sem prazo automático</span>
      </div>
    );
  }

  if (paused) {
    return (
      <div
        data-testid="roll-timer-status"
        className="flex items-center justify-between gap-2 rounded-lg border border-amber-400/45 bg-amber-950/55 px-2.5 py-1.5 text-[11px] text-amber-200"
      >
        <span>Temporizador pausado pelo Mestre</span>
        {typeof leftMs === "number" && <span className="font-mono">{formatSeconds(leftMs)}</span>}
      </div>
    );
  }

  const denom = Math.max(1, totalMs || DEFAULT_INTERACTIVE_ROLL_TIMEOUT_MS);
  const ratio =
    waitingAvailability || leftMs === null
      ? 1
      : Math.max(0, Math.min(1, leftMs / denom));
  const urgent = leftMs !== null && leftMs <= 3000;

  return (
    <div className="space-y-1" data-testid="roll-timer-status">
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className={urgent ? "font-semibold text-amber-300" : "text-[#cbb699]"}>
          {waitingAvailability
            ? "Preparando janela de rolagem..."
            : leftMs !== null && leftMs <= 0
              ? "Tempo esgotado — resolvendo automaticamente..."
              : "Auto-rolagem se não clicar"}
        </span>
        {leftMs !== null && (
          <span
            className={`font-mono text-xs font-semibold ${
              urgent ? "text-amber-300" : "text-[#f3e6d0]"
            }`}
          >
            {formatSeconds(leftMs)}
          </span>
        )}
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#2e2219]">
        <div
          className={`h-full transition-[width] duration-100 motion-reduce:transition-none ${
            urgent ? "bg-amber-400" : barColor
          }`}
          style={{ width: `${Math.round(ratio * 100)}%` }}
        />
      </div>
    </div>
  );
}

function ModifiersRow({ req }: { req: PendingRollRequest }) {
  if (req.dieSides === 100) {
    return (
      <p className="text-[11px] text-rose-200/90">
        Chance de estabilizar: <strong>{req.chancePercent ?? 10}%</strong> (01–10 estabiliza · 11–00 perde 1 PV · morre em −10 PV)
      </p>
    );
  }
  const hasMods = req.modifiers.length > 0;
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-[11px]" title={req.tooltip}>
      <span className="rounded-md border border-[#d4a054]/35 bg-[#241912] px-2 py-0.5 font-mono font-semibold text-[#f5cf82]">
        d20 {formatBonus(req.bonus)}
      </span>
      {hasMods &&
        req.modifiers.map((mod, idx) => (
          <span
            key={`${mod.label}-${idx}`}
            className="rounded-md bg-white/5 px-1.5 py-0.5 text-[#d7c4aa]"
          >
            {mod.label} {formatBonus(mod.value)}
          </span>
        ))}
      {req.dcVisibility === "public" && typeof req.dc === "number" && (
        <span className="rounded-md border border-sky-400/40 bg-sky-950/70 px-2 py-0.5 font-semibold text-sky-200">
          CD {req.dc}
        </span>
      )}
      {req.dcVisibility !== "public" && req.kind !== "initiative" && req.kind !== "opposed" && (
        <span className="rounded-md border border-[#5a432d] bg-[#1f1610] px-2 py-0.5 text-[#b9a48a]">
          CD secreta (Mestre)
        </span>
      )}
    </div>
  );
}

function GmTimerControls({
  timerPaused,
  timerMode,
  busy,
  onGmRollControl,
}: {
  timerPaused: boolean;
  timerMode: "timed-10s" | "narrative-no-deadline";
  busy?: boolean;
  onGmRollControl: (control: GmRollTimerControlAction) => void | Promise<unknown>;
}) {
  return (
    <div
      data-testid="gm-roll-controls"
      className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-[#d4a054]/20 pt-2.5"
    >
      <span className="text-[10px] font-semibold uppercase tracking-wide text-[#d4a054]">
        Mestre:
      </span>
      {timerMode === "timed-10s" && (
        <>
          <button
            type="button"
            disabled={busy}
            data-testid="gm-roll-pause-toggle"
            onClick={() => void onGmRollControl({ action: timerPaused ? "resume" : "pause" })}
            className="rounded-lg border border-[#d4a054]/40 bg-[#2a1e15] px-2.5 py-1 text-[11px] font-medium text-[#f3e6d0] hover:bg-[#3a2a1c] disabled:opacity-50"
          >
            {timerPaused ? "Retomar timer" : "Pausar timer"}
          </button>
          <button
            type="button"
            disabled={busy}
            data-testid="gm-roll-extend-10s"
            onClick={() => void onGmRollControl({ action: "extend", extraMs: 10_000 })}
            className="rounded-lg border border-[#d4a054]/40 bg-[#2a1e15] px-2.5 py-1 text-[11px] font-medium text-[#f3e6d0] hover:bg-[#3a2a1c] disabled:opacity-50"
          >
            +10s
          </button>
        </>
      )}
      <button
        type="button"
        disabled={busy}
        data-testid="gm-roll-mode-toggle"
        onClick={() =>
          void onGmRollControl({
            action: "set-mode",
            mode:
              timerMode === "narrative-no-deadline"
                ? "timed-10s"
                : "narrative-no-deadline",
          })
        }
        className="rounded-lg border border-[#d4a054]/40 bg-[#2a1e15] px-2.5 py-1 text-[11px] font-medium text-[#f5cf82] hover:bg-[#3a2a1c] disabled:opacity-50"
      >
        {timerMode === "narrative-no-deadline" ? "Ativar 10s" : "Modo narrativo"}
      </button>
    </div>
  );
}

/**
 * Componente reutilizável de Rolagens Interativas (P1 Iniciativa, P2 Morrendo d%,
 * P3 Saves/Armadilhas/Opostos/Perícias/Concentração, P4 Controles do Mestre e Fallback 10s).
 *
 * Nunca gera RNG no cliente e não depende de áudio/mixer.
 */
export function InteractiveRollPrompt({
  interactiveRolls,
  standalonePending,
  standaloneRecentResolved,
  serverNowMs,
  canResolveRequest,
  onResolveRoll,
  onResolveBatch,
  onTimeoutCheck,
  busy = false,
  phone = false,
  isGm = false,
  onGmRollControl,
  canResolveByAiLease,
  onResolveByAiLease,
  reclaimLeaseForRequest,
  onReclaimLease,
  hotkeysEnabled = true,
}: InteractiveRollPromptProps) {
  const pending = useMemo(
    () =>
      interactiveRolls
        ? interactiveRolls.pending.filter((req) => req.status === "pending")
        : (standalonePending ?? []).filter((req) => req.status === "pending"),
    [interactiveRolls, standalonePending],
  );
  const recentResolved = useMemo(
    () => interactiveRolls?.recentResolved ?? standaloneRecentResolved ?? [],
    [interactiveRolls, standaloneRecentResolved],
  );
  const timerPaused = Boolean(interactiveRolls?.timerPaused);
  const timerMode = interactiveRolls?.timerMode ?? "timed-10s";
  const isInitiativePhase = interactiveRolls?.phase === "initiative";
  const hasTimedPending =
    !timerPaused &&
    timerMode === "timed-10s" &&
    pending.some((req) => req.deadlineAtMs !== null);

  const nowMs = useSyncedClock(serverNowMs, hasTimedPending || pending.length > 0);

  // Toast breve para feedback explícito de auto-rolagem após 10s ou fim de iniciativa
  const [dismissedToastIds, setDismissedToastIds] = useState<Record<string, boolean>>({});
  const recentToastItems = useMemo(() => {
    const cutoff = nowMs - 68_000;
    return recentResolved
      .filter(
        (req) =>
          (req.resolutionSource === "timeout" ||
            (req.kind === "dying-stabilize" && req.status === "resolved") ||
            (req.kind === "save" && req.status === "resolved") ||
            (req.kind === "opposed" && req.status === "resolved")) &&
          !dismissedToastIds[req.id] &&
          (typeof req.resolvedAtMs !== "number" || req.resolvedAtMs >= cutoff),
      )
      .slice(-3);
  }, [recentResolved, dismissedToastIds, nowMs]);

  // Disparo controlado de timeout quando o prazo expira no relógio sincronizado
  const lastTimeoutFireRef = useRef<{ key: string; at: number } | null>(null);
  const earliestDeadline = useMemo(() => {
    if (!hasTimedPending) return null;
    let min: number | null = null;
    for (const req of pending) {
      if (req.deadlineAtMs === null) continue;
      if (min === null || req.deadlineAtMs < min) min = req.deadlineAtMs;
    }
    return min;
  }, [hasTimedPending, pending]);

  const revisionKey = `${interactiveRolls?.revision ?? 0}:${pending.map((p) => `${p.id}@${p.version}:${p.deadlineAtMs}`).join(",")}`;

  useEffect(() => {
    if (!onTimeoutCheck || earliestDeadline === null || timerPaused || timerMode !== "timed-10s") {
      return;
    }
    if (nowMs < earliestDeadline) return;
    const prev = lastTimeoutFireRef.current;
    const realNow = Date.now();
    if (prev && prev.key === revisionKey && realNow - prev.at < 1200) {
      return;
    }
    lastTimeoutFireRef.current = { key: revisionKey, at: realNow };
    void onTimeoutCheck();
  }, [earliestDeadline, nowMs, onTimeoutCheck, revisionKey, timerPaused, timerMode]);

  const controllablePending = useMemo(
    () => pending.filter((req) => canResolveRequest(req)),
    [pending, canResolveRequest],
  );
  const primaryControllable = controllablePending[0] ?? null;

  // Evita cliques duplos na mesma rolagem antes do round-trip voltar
  const [inFlightIds, setInFlightIds] = useState<Record<string, boolean>>({});
  const triggerSingle = useCallback(
    async (req: PendingRollRequest) => {
      if (busy || inFlightIds[req.id]) return;
      setInFlightIds((curr) => ({ ...curr, [req.id]: true }));
      try {
        await onResolveRoll(req);
      } finally {
        setInFlightIds((curr) => {
          const next = { ...curr };
          delete next[req.id];
          return next;
        });
      }
    },
    [busy, inFlightIds, onResolveRoll],
  );

  const triggerBatch = useCallback(
    async (reqs: PendingRollRequest[]) => {
      if (busy || reqs.length === 0) return;
      const fresh = reqs.filter((r) => !inFlightIds[r.id]);
      if (fresh.length === 0) return;
      setInFlightIds((curr) => {
        const next = { ...curr };
        for (const r of fresh) next[r.id] = true;
        return next;
      });
      try {
        if (onResolveBatch) {
          await onResolveBatch(fresh);
        } else {
          for (const r of fresh) {
            await onResolveRoll(r);
          }
        }
      } finally {
        setInFlightIds((curr) => {
          const next = { ...curr };
          for (const r of fresh) delete next[r.id];
          return next;
        });
      }
    },
    [busy, inFlightIds, onResolveBatch, onResolveRoll],
  );

  // Atalho de teclado acessível: tecla 'R' rola o pedido principal (sem roubar inputs de texto)
  useEffect(() => {
    if (!hotkeysEnabled || !primaryControllable || busy) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        (target instanceof HTMLElement && target.isContentEditable)
      ) {
        return;
      }
      if (event.key.toLowerCase() === "r") {
        if (nowMs < primaryControllable.availableAtMs) return;
        event.preventDefault();
        if (event.shiftKey && controllablePending.length > 1) {
          if (controllablePending.some((r) => nowMs < r.availableAtMs)) return;
          void triggerBatch(controllablePending);
        } else {
          void triggerSingle(primaryControllable);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [hotkeysEnabled, primaryControllable, controllablePending, busy, nowMs, triggerSingle, triggerBatch]);

  // ── 1. Fase de Iniciativa (modal/banner central antes do combate iniciar) ──
  if (isInitiativePhase && interactiveRolls) {
    const entries: InitiativeRollEntry[] = Object.values(
      interactiveRolls.initiativeRolls ?? {},
    );
    const rolledEntries = entries
      .filter((e) => e.status === "rolled")
      .sort(
        (a, b) =>
          (b.total ?? 0) - (a.total ?? 0) ||
          b.bonus - a.bonus ||
          (b.tieBreakerRoll ?? 0) - (a.tieBreakerRoll ?? 0) ||
          a.name.localeCompare(b.name, "pt-BR"),
      );
    const pendingEntries = entries.filter((e) => e.status === "pending");
    const orderedRoster = [...rolledEntries, ...pendingEntries];

    const firstInitPending = pending.find((p) => p.kind === "initiative") ?? pending[0];
    const waitingAvailability = Boolean(
      firstInitPending && nowMs < firstInitPending.availableAtMs,
    );
    const leftMs =
      earliestDeadline !== null
        ? Math.max(0, earliestDeadline - nowMs)
        : (firstInitPending?.remainingMsWhenPaused ?? null);
    const totalMs = firstInitPending?.timeoutMs ?? interactiveRolls.defaultTimeoutMs;

    return (
      <div
        role="dialog"
        aria-modal="false"
        aria-label="Rolagem de iniciativa"
        data-testid="interactive-initiative-prompt"
        className={`pointer-events-auto z-50 flex max-h-[min(82dvh,640px)] flex-col overflow-hidden rounded-2xl border border-[#d4a054]/80 bg-[#17100c]/95 shadow-2xl backdrop-blur-md ${
          phone
            ? "fixed inset-x-2 top-[max(0.75rem,env(safe-area-inset-top))] mx-auto w-[min(374px,calc(100vw-16px))]"
            : "absolute left-1/2 top-1/2 w-[min(560px,calc(100%-32px))] -translate-x-1/2 -translate-y-1/2"
        }`}
      >
        <div className="border-b border-[#d4a054]/25 bg-gradient-to-r from-[#281b11] via-[#1c130d] to-[#281b11] px-4 py-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#d4a054]">
                Início de Combate · D&D 3.5
              </p>
              <h2 className="mt-0.5 text-base font-bold text-[#f7ebd4] phone:text-sm">
                Role sua iniciativa!
              </h2>
            </div>
            <span className="rounded-full border border-[#d4a054]/45 bg-[#2a1d13] px-2.5 py-1 text-[11px] font-semibold text-[#f5cf82]">
              {rolledEntries.length}/{entries.length} rolados
            </span>
          </div>
          <div className="mt-2.5">
            <CountdownBar
              leftMs={leftMs}
              totalMs={totalMs}
              paused={timerPaused}
              narrativeNoDeadline={timerMode === "narrative-no-deadline"}
              waitingAvailability={waitingAvailability}
              barColor="bg-[#d4a054]"
            />
          </div>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
          {/* Pedidos acionáveis pelo usuário atual (inclusive Dino/companheiros) */}
          {controllablePending.length > 0 ? (
            <div className="space-y-2" data-testid="initiative-controllable-list">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-medium text-[#e6d7be]">
                  {controllablePending.length === 1
                    ? "Clique para lançar seu d20 (tecla R):"
                    : `Você controla ${controllablePending.length} personagens neste encontro:`}
                </p>
                {controllablePending.length > 1 && (
                  <button
                    type="button"
                    disabled={busy || controllablePending.some((r) => nowMs < r.availableAtMs)}
                    data-testid="roll-all-mine-btn"
                    onClick={() => void triggerBatch(controllablePending)}
                    className="rounded-lg border border-[#f5cf82]/60 bg-[#3a2816] px-3 py-1.5 text-xs font-semibold text-[#ffe2a4] hover:bg-[#4d351d] disabled:opacity-50"
                  >
                    Rolar todos os meus ({controllablePending.length})
                  </button>
                )}
              </div>

              <div className="space-y-2">
                {controllablePending.map((req) => {
                  const rolling = Boolean(inFlightIds[req.id]);
                  return (
                    <div
                      key={req.id}
                      data-testid={`pending-roll-card-${req.actorId}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#d4a054]/45 bg-[#241911]/95 px-3 py-2.5"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        {req.actorPortrait ? (
                          <CharacterAvatar
                            name={req.actorName}
                            portrait={req.actorPortrait}
                            characterId={req.actorId}
                            tokenId={req.actorTokenId}
                            size="xs"
                            shape="circle"
                          />
                        ) : (
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#1d4560] text-xs font-bold text-[#f3e6d0]">
                            {initials(req.actorName)}
                          </span>
                        )}
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="truncate text-sm font-semibold text-[#f7ebd4]">
                              {req.actorName}
                            </p>
                            {req.isCompanion && (
                              <span className="rounded-full border border-amber-400/50 bg-amber-950/80 px-1.5 py-0.5 text-[10px] font-medium text-amber-200">
                                Companheiro
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-[#cbb699]" title={req.tooltip}>
                            d20 {formatBonus(req.bonus)}
                            {req.modifiers.length > 0
                              ? ` (${req.modifiers.map((m) => `${m.label} ${formatBonus(m.value)}`).join(", ")})`
                              : ""}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busy || rolling || nowMs < req.availableAtMs}
                        data-testid={`roll-btn-${req.id}`}
                        data-actor-id={req.actorId}
                        onClick={() => void triggerSingle(req)}
                        className="shrink-0 rounded-xl bg-[#c88a2e] px-4 py-2 text-xs font-bold text-[#170f0a] shadow-md transition hover:bg-[#e09f3e] disabled:opacity-50 phone:min-h-[44px] phone:w-full"
                      >
                        {rolling ? "Rolando..." : nowMs < req.availableAtMs ? "Aguardando..." : "🎲 Rolar d20"}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div
              data-testid="initiative-waiting-others"
              className="space-y-2 rounded-xl border border-[#d4a054]/25 bg-[#201610] px-3 py-2.5 text-xs text-[#e6d7be]"
            >
              <p>Aguardando os demais participantes rolarem a iniciativa...</p>
              {pending.map((req) => {
                const aiEligible = Boolean(
                  isGm && canResolveByAiLease?.(req) && onResolveByAiLease,
                );
                const reclaim = reclaimLeaseForRequest?.(req) ?? null;
                if (!aiEligible && !reclaim) return null;
                return (
                  <div
                    key={req.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#d4a054]/30 bg-[#17100c] px-2.5 py-2"
                  >
                    <span className="text-[11px] text-[#f3e6d0]">
                      {aiEligible
                        ? `${req.actorName} (delegado à IA local)`
                        : `${req.actorName} está sob controle temporário (${reclaim!.controllerLabel})`}
                    </span>
                    {aiEligible ? (
                      <button
                        type="button"
                        disabled={busy || nowMs < req.availableAtMs}
                        data-testid={`roll-ai-lease-btn-${req.id}`}
                        onClick={() => void onResolveByAiLease!(req)}
                        className="rounded-lg bg-amber-600 px-3 py-1.5 text-[11px] font-bold text-[#170f0a] hover:bg-amber-500 disabled:opacity-50"
                      >
                        🤖 IA resolver
                      </button>
                    ) : (
                      reclaim &&
                      onReclaimLease && (
                        <button
                          type="button"
                          disabled={busy}
                          data-testid={`roll-reclaim-lease-btn-${req.actorId}`}
                          onClick={() => void onReclaimLease(reclaim.leaseId)}
                          className="rounded-lg border border-sky-400/60 bg-sky-950/80 px-3 py-1.5 text-[11px] font-semibold text-sky-100 hover:bg-sky-900 disabled:opacity-50"
                        >
                          Retomar controle
                        </button>
                      )
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Lista de ordem ao vivo (d20 natural + bônus = total, destaque nat 20/1, desempate SRD) */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#b9a48a]">
              Ordem de Iniciativa (SRD 3.5)
            </p>
            <ol className="space-y-1" data-testid="initiative-roster">
              {orderedRoster.map((entry, idx) => {
                const isNat20 = entry.status === "rolled" && entry.natural === 20;
                const isNat1 = entry.status === "rolled" && entry.natural === 1;
                const isTimeout = entry.resolutionSource === "timeout";
                return (
                  <li
                    key={entry.combatantId}
                    data-testid={`initiative-row-${entry.combatantId}`}
                    className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs ${
                      entry.status === "rolled"
                        ? isNat20
                          ? "border-[#f5cf82]/70 bg-[#2e2212]"
                          : isNat1
                            ? "border-rose-500/50 bg-[#261414]"
                            : "border-[#3a2a1c] bg-[#1e1611]"
                        : "border-dashed border-[#3a2a1c] bg-[#140f0c]/70"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="w-5 shrink-0 font-mono text-[11px] text-[#b9a48a]">
                        {entry.status === "rolled" ? `${idx + 1}º` : "…"}
                      </span>
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${
                          entry.team === "party" ? "bg-sky-400" : "bg-rose-400"
                        }`}
                      />
                      <span className="truncate font-medium text-[#f3e6d0]">{entry.name}</span>
                      {entry.isCompanion && (
                        <span className="rounded bg-amber-950/75 px-1 text-[10px] text-amber-200">
                          Companheiro
                        </span>
                      )}
                      {isNat20 && (
                        <span
                          data-testid="nat20-badge"
                          className="rounded-full bg-[#d4a054]/25 px-1.5 py-0.5 text-[10px] font-bold text-[#ffe29a]"
                        >
                          20 natural!
                        </span>
                      )}
                      {isNat1 && (
                        <span
                          data-testid="nat1-badge"
                          className="rounded-full bg-rose-900/60 px-1.5 py-0.5 text-[10px] font-bold text-rose-200"
                        >
                          1 natural!
                        </span>
                      )}
                      {isTimeout && (
                        <span
                          data-testid="timeout-fallback-badge"
                          className="rounded bg-amber-900/60 px-1.5 py-0.5 text-[10px] text-amber-200"
                        >
                          Rolado automaticamente após 10s
                        </span>
                      )}
                    </div>
                    <div className="shrink-0 text-right font-mono">
                      {entry.status === "rolled" ? (
                        <span className="text-[#f5cf82]" title={entry.tieBreakerRoll ? `Desempate SRD: d20 ${entry.tieBreakerRoll}` : undefined}>
                          <span className="text-[#cbb699]">
                            [{entry.natural}] {formatBonus(entry.bonus)} ={" "}
                          </span>
                          <strong className="text-sm text-[#ffe29a]">{entry.total}</strong>
                          {entry.tieBreakerRoll !== undefined && (
                            <span className="ml-1 text-[10px] text-[#b9a48a]">
                              (desemp. {entry.tieBreakerRoll})
                            </span>
                          )}
                        </span>
                      ) : (
                        <span className="animate-pulse text-[11px] text-[#a79278] motion-reduce:animate-none">
                          Aguardando...
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>

          {isGm && onGmRollControl && (
            <GmTimerControls
              timerPaused={timerPaused}
              timerMode={timerMode}
              busy={busy}
              onGmRollControl={onGmRollControl}
            />
          )}
        </div>
      </div>
    );
  }

  // ── 2. Banner central de rolagens pendentes durante combate / exploração (d%, saves, armadilhas, opostos, perícias) ──
  if (pending.length > 0) {
    const leadReq = primaryControllable ?? pending[0]!;
    const accent = rollAccentStyles(leadReq.kind);
    const waitingAvailability = nowMs < leadReq.availableAtMs;
    const leftMs =
      earliestDeadline !== null
        ? Math.max(0, earliestDeadline - nowMs)
        : (leadReq.remainingMsWhenPaused ?? null);
    const totalMs = leadReq.timeoutMs || DEFAULT_INTERACTIVE_ROLL_TIMEOUT_MS;

    return (
      <div
        role="dialog"
        aria-modal="false"
        aria-label={leadReq.title}
        data-testid="interactive-roll-prompt"
        data-roll-kind={leadReq.kind}
        className={`pointer-events-auto z-50 flex max-h-[min(76dvh,540px)] flex-col overflow-hidden rounded-2xl border ${accent.border} bg-[#17100c]/95 shadow-2xl backdrop-blur-md ${
          phone
            ? "fixed inset-x-2 top-[max(0.75rem,env(safe-area-inset-top))] mx-auto w-[min(374px,calc(100vw-16px))]"
            : "absolute left-1/2 top-16 w-[min(480px,calc(100%-32px))] -translate-x-1/2"
        }`}
      >
        <div className="border-b border-white/10 bg-[#201610]/95 px-4 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${accent.badgeBg} ${accent.badgeText}`}
            >
              {accent.kindLabel}
            </span>
            {pending.length > 1 && (
              <span className="text-[11px] font-medium text-[#cbb699]">
                {pending.length} rolagens pendentes
              </span>
            )}
          </div>
          <h2 className="mt-1 text-sm font-bold text-[#f7ebd4]">{leadReq.title}</h2>
          <p className="mt-0.5 text-xs text-[#d7c4aa]">{leadReq.narrative}</p>
          <div className="mt-2">
            <CountdownBar
              leftMs={leftMs}
              totalMs={totalMs}
              paused={timerPaused}
              narrativeNoDeadline={timerMode === "narrative-no-deadline"}
              waitingAvailability={waitingAvailability}
              barColor={accent.barColor}
            />
          </div>
        </div>

        <div className="flex-1 space-y-2.5 overflow-y-auto px-4 py-3">
          {controllablePending.length > 1 && (
            <div className="flex justify-end">
              <button
                type="button"
                disabled={busy || controllablePending.some((r) => nowMs < r.availableAtMs)}
                data-testid="roll-all-mine-btn"
                onClick={() => void triggerBatch(controllablePending)}
                className="rounded-lg border border-[#f5cf82]/55 bg-[#3a2816] px-3 py-1.5 text-xs font-semibold text-[#ffe2a4] hover:bg-[#4d351d] disabled:opacity-50"
              >
                Rolar todos os meus ({controllablePending.length})
              </button>
            </div>
          )}

          {pending.map((req) => {
            const canRoll = canResolveRequest(req);
            const rolling = Boolean(inFlightIds[req.id]);
            const reqAccent = rollAccentStyles(req.kind);
            const dieText = req.dieSides === 100 ? "Rolar d%" : "Rolar d20";
            return (
              <div
                key={req.id}
                data-testid={`pending-roll-card-${req.actorId}`}
                className="space-y-2 rounded-xl border border-white/10 bg-[#221711]/90 p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="truncate text-sm font-semibold text-[#f7ebd4]">
                        {req.actorName}
                      </p>
                      {req.isCompanion && (
                        <span className="rounded-full bg-amber-950/80 px-1.5 py-0.5 text-[10px] text-amber-200">
                          Companheiro
                        </span>
                      )}
                      {req.sourceHiddenFromPlayers && (
                        <span className="rounded bg-[#2b1f17] px-1.5 py-0.5 text-[10px] text-[#b9a48a]">
                          Origem oculta
                        </span>
                      )}
                    </div>
                    {req.id !== leadReq.id && (
                      <p className="mt-0.5 text-[11px] text-[#cbb699]">{req.title}</p>
                    )}
                  </div>

                  {canRoll ? (
                    <button
                      type="button"
                      disabled={busy || rolling || nowMs < req.availableAtMs}
                      data-testid={`roll-btn-${req.id}`}
                      data-actor-id={req.actorId}
                      onClick={() => void triggerSingle(req)}
                      className={`shrink-0 rounded-xl px-4 py-2 text-xs font-bold shadow-md transition disabled:opacity-50 phone:min-h-[44px] phone:w-full ${reqAccent.ctaBg}`}
                    >
                      {rolling ? "Rolando..." : nowMs < req.availableAtMs ? "Aguardando..." : `🎲 ${dieText}`}
                    </button>
                  ) : isGm && canResolveByAiLease?.(req) && onResolveByAiLease ? (
                    <button
                      type="button"
                      disabled={busy || rolling || nowMs < req.availableAtMs}
                      data-testid={`roll-ai-lease-btn-${req.id}`}
                      data-actor-id={req.actorId}
                      onClick={() => void onResolveByAiLease(req)}
                      className="shrink-0 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-bold text-[#170f0a] shadow-md transition hover:bg-amber-500 disabled:opacity-50 phone:min-h-[44px] phone:w-full"
                    >
                      🤖 IA resolver
                    </button>
                  ) : (() => {
                    const reclaim = reclaimLeaseForRequest?.(req) ?? null;
                    if (reclaim && onReclaimLease) {
                      return (
                        <button
                          type="button"
                          disabled={busy}
                          data-testid={`roll-reclaim-lease-btn-${req.actorId}`}
                          onClick={() => void onReclaimLease(reclaim.leaseId)}
                          className="shrink-0 rounded-xl border border-sky-400/60 bg-sky-950/80 px-3.5 py-2 text-xs font-semibold text-sky-100 transition hover:bg-sky-900 disabled:opacity-50 phone:min-h-[44px] phone:w-full"
                        >
                          Retomar controle
                        </button>
                      );
                    }
                    return (
                      <span
                        data-testid={`roll-waiting-${req.actorId}`}
                        className="rounded-lg border border-white/10 bg-[#17100c] px-2.5 py-1 text-[11px] text-[#b9a48a]"
                      >
                        {req.authorizedController === "player"
                          ? "Aguardando jogador..."
                          : req.authorizedController === "gm"
                            ? "Aguardando Mestre..."
                            : "Resolvendo..."}
                      </span>
                    );
                  })()}
                </div>

                <ModifiersRow req={req} />
              </div>
            );
          })}

          {isGm && onGmRollControl && (
            <GmTimerControls
              timerPaused={timerPaused}
              timerMode={timerMode}
              busy={busy}
              onGmRollControl={onGmRollControl}
            />
          )}
        </div>
      </div>
    );
  }

  // ── 3. Toast discreto (não-bloqueante) para fallback automático após 10s e resultados recentes ──
  const fallbackToasts = recentToastItems.filter((r) => r.resolutionSource === "timeout");
  if (fallbackToasts.length === 0) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="interactive-roll-fallback-toast"
      className={`pointer-events-auto z-40 flex flex-col gap-1.5 ${
        phone
          ? "fixed inset-x-3 top-14 mx-auto max-w-sm"
          : "absolute right-4 top-16 w-80"
      }`}
    >
      {fallbackToasts.map((req) => (
        <div
          key={req.id}
          className="flex items-start justify-between gap-2 rounded-xl border border-amber-500/50 bg-[#1b130e]/95 px-3 py-2 text-xs shadow-lg backdrop-blur-sm"
        >
          <div className="min-w-0">
            <p className="font-semibold text-amber-300">
              {req.result?.fallbackLabelPt ?? "Rolado automaticamente após 10s"}
            </p>
            <p className="mt-0.5 text-[11px] text-[#e6d7be]">
              {req.result?.summaryPt ?? `${req.actorName}: ${req.title}`}
            </p>
          </div>
          <button
            type="button"
            aria-label="Fechar aviso"
            onClick={() =>
              setDismissedToastIds((curr) => ({ ...curr, [req.id]: true }))
            }
            className="shrink-0 rounded px-1.5 py-0.5 text-[11px] text-[#b9a48a] hover:bg-white/10 hover:text-white"
          >
            ✕
          </button>
        </div>
      ))}
    </div>
  );
}

/**
 * Banner interativo com barra de 10s sincronizada para pedidos de teste / armadilhas de cena na Mesa GM.
 */
export function GmSceneCheckPrompt({
  requests,
  serverNowMs,
  yourHeroId,
  isGm,
  heroNameById,
  busy = false,
  phone = false,
  onFulfill,
  onCancel,
  onTimeoutCheck,
}: {
  requests: GmPendingCheckRequest[];
  serverNowMs?: number | null;
  yourHeroId?: string | null;
  isGm: boolean;
  heroNameById: Record<string, string>;
  busy?: boolean;
  phone?: boolean;
  onFulfill: (requestId: string, heroId: string) => void | Promise<unknown>;
  onCancel?: (requestId: string) => void | Promise<unknown>;
  onTimeoutCheck?: () => void | Promise<unknown>;
}) {
  const hasTimed = requests.some((r) => typeof r.deadlineAtMs === "number");
  const nowMs = useSyncedClock(serverNowMs, hasTimed);
  const lastFiredRef = useRef<{ key: string; at: number } | null>(null);

  const earliestDeadline = useMemo(() => {
    let min: number | null = null;
    for (const req of requests) {
      if (typeof req.deadlineAtMs !== "number") continue;
      if (min === null || req.deadlineAtMs < min) min = req.deadlineAtMs;
    }
    return min;
  }, [requests]);

  const key = requests.map((r) => `${r.id}:${r.deadlineAtMs ?? ""}`).join(",");

  useEffect(() => {
    if (!onTimeoutCheck || earliestDeadline === null) return;
    if (nowMs < earliestDeadline) return;
    const prev = lastFiredRef.current;
    const realNow = Date.now();
    if (prev && prev.key === key && realNow - prev.at < 1200) return;
    lastFiredRef.current = { key, at: realNow };
    void onTimeoutCheck();
  }, [earliestDeadline, key, nowMs, onTimeoutCheck]);

  if (requests.length === 0) return null;

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-label="Testes e armadilhas pendentes na cena"
      data-testid="gm-scene-check-prompt"
      className={`pointer-events-auto z-50 space-y-2 rounded-2xl border border-amber-500/75 bg-[#17100c]/95 p-3 shadow-2xl backdrop-blur-md ${
        phone
          ? "fixed inset-x-2 top-[max(0.75rem,env(safe-area-inset-top))] mx-auto w-[min(374px,calc(100vw-16px))]"
          : "mx-auto w-full max-w-xl"
      }`}
    >
      {requests.map((req) => {
        const isTrap = req.sourceKind === "trap";
        const targetIds =
          req.targetHeroIds === "all" ? Object.keys(heroNameById) : req.targetHeroIds;
        const pendingHeroIds = targetIds.filter(
          (id) => !req.fulfilledHeroIds.includes(id),
        );
        const myPendingTarget =
          !isGm && yourHeroId && pendingHeroIds.includes(yourHeroId)
            ? yourHeroId
            : null;
        const leftMs =
          typeof req.deadlineAtMs === "number"
            ? Math.max(0, req.deadlineAtMs - nowMs)
            : null;
        return (
          <div
            key={req.id}
            data-testid={`scene-check-card-${req.id}`}
            className="space-y-2 rounded-xl border border-[#d4a054]/35 bg-[#221711]/95 p-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="rounded-full border border-amber-500/45 bg-amber-950/80 px-2 py-0.5 text-[10px] font-semibold uppercase text-amber-200">
                  {isTrap
                    ? "Armadilha · Teste de Resistência"
                    : req.mode === "save"
                      ? "Teste de Resistência"
                      : "Teste de Perícia"}
                </span>
                <p className="mt-1 text-sm font-bold text-[#f7ebd4]">{req.label}</p>
                <p className="text-[11px] text-[#cbb699]">
                  {req.showDcToPlayers && typeof req.dc === "number"
                    ? `CD ${req.dc}`
                    : isGm && typeof req.dc === "number"
                      ? `CD ${req.dc} (oculta aos jogadores)`
                      : "CD secreta (Mestre)"}
                </p>
              </div>
              {myPendingTarget ? (
                <button
                  type="button"
                  disabled={busy}
                  data-testid={`scene-check-roll-btn-${req.id}`}
                  onClick={() => void onFulfill(req.id, myPendingTarget)}
                  className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-[#170f0a] shadow-md hover:bg-amber-500 disabled:opacity-50 phone:min-h-[44px] phone:w-full"
                >
                  🎲 Rolar d20
                </button>
              ) : isGm ? (
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-[#b9a48a]">
                    Aguardando:{" "}
                    {pendingHeroIds.map((id) => heroNameById[id] ?? id).join(", ")}
                  </span>
                  {onCancel && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void onCancel(req.id)}
                      className="rounded-lg border border-white/15 bg-[#2d2018] px-2 py-1 text-[11px] text-[#e6d7be] hover:bg-[#3d2c21]"
                    >
                      Cancelar
                    </button>
                  )}
                </div>
              ) : (
                <span className="text-[11px] text-[#b9a48a]">
                  Aguardando{" "}
                  {pendingHeroIds.map((id) => heroNameById[id] ?? id).join(", ")}...
                </span>
              )}
            </div>
            {leftMs !== null && (
              <CountdownBar
                leftMs={leftMs}
                totalMs={DEFAULT_INTERACTIVE_ROLL_TIMEOUT_MS}
                paused={false}
                narrativeNoDeadline={false}
                waitingAvailability={false}
                barColor="bg-amber-400"
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
