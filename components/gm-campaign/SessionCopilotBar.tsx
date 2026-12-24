"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { GmSessionPhase } from "@/lib/game/gm-campaign/types";
import type { SessionProposalDto } from "@/lib/game/gm-copilot/proposals";
import { gmFetch } from "./client-api";

interface SessionCopilotStatusDto {
  liveSessionFeatureEnabled: boolean;
  mcpAllowedForUser: boolean;
  sessionId: string;
  campaignId: string;
  phase: GmSessionPhase;
  readEnabled: boolean;
  proposeEnabled?: boolean;
  pendingProposalsCount?: number;
  enabledAt: string | null;
  expiresAt: string | null;
}

interface ProposalsListResponse {
  sessionRevision: number;
  sessionPhase: GmSessionPhase;
  pending: SessionProposalDto[];
  recentResolved: SessionProposalDto[];
}

interface SessionCopilotBarProps {
  campaignId: string;
  sessionId: string;
  phase: GmSessionPhase;
  revision?: number;
  proposalsSignal?: number;
  onPendingProposalsChange?: (count: number) => void;
  onProposalApproved?: () => void;
}

function formatExpiryTime(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

type TrayEntry =
  | { kind: "single"; proposal: SessionProposalDto }
  | {
      kind: "batch";
      batchId: string;
      batchTitle: string;
      proposals: SessionProposalDto[];
    };

export function SessionCopilotBar({
  campaignId,
  sessionId,
  phase,
  revision,
  proposalsSignal = 0,
  onPendingProposalsChange,
  onProposalApproved,
}: SessionCopilotBarProps) {
  const [status, setStatus] = useState<SessionCopilotStatusDto | null>(null);
  const [pending, setPending] = useState<SessionProposalDto[]>([]);
  const [excludedIds, setExcludedIds] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [busyProposalId, setBusyProposalId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    gmFetch<SessionCopilotStatusDto>(
      `/api/mesa/${campaignId}/sessoes/${sessionId}/copilot`,
    )
      .then((data) => {
        if (!active) return;
        setStatus(data);
        setError(null);
      })
      .catch(() => {
        if (!active) return;
        setStatus(null);
      });
    return () => {
      active = false;
    };
  }, [campaignId, sessionId, phase]);

  const shouldFetchProposals = Boolean(
    status?.liveSessionFeatureEnabled &&
      status?.mcpAllowedForUser &&
      phase !== "closed" &&
      (status.proposeEnabled ||
        (status.pendingProposalsCount ?? 0) > 0 ||
        proposalsSignal > 0),
  );

  const loadProposals = useCallback(async () => {
    try {
      const data = await gmFetch<ProposalsListResponse>(
        `/api/mesa/${campaignId}/sessoes/${sessionId}/copilot-proposals`,
      );
      setPending(data.pending);
      onPendingProposalsChange?.(data.pending.length);
    } catch {
      // Silencia erro transitório de listagem para não travar a mesa
    }
  }, [campaignId, sessionId, onPendingProposalsChange]);

  useEffect(() => {
    if (!shouldFetchProposals) {
      onPendingProposalsChange?.(0);
      return;
    }
    let active = true;
    gmFetch<ProposalsListResponse>(
      `/api/mesa/${campaignId}/sessoes/${sessionId}/copilot-proposals`,
    )
      .then((data) => {
        if (!active) return;
        setPending(data.pending);
        onPendingProposalsChange?.(data.pending.length);
      })
      .catch(() => {
        // Silencia erro transitório de listagem para não travar a mesa
      });
    return () => {
      active = false;
    };
  }, [shouldFetchProposals, campaignId, sessionId, revision, proposalsSignal, onPendingProposalsChange]);

  const visiblePending = useMemo(
    () => (shouldFetchProposals ? pending : []),
    [shouldFetchProposals, pending],
  );

  const trayEntries = useMemo<TrayEntry[]>(() => {
    const entries: TrayEntry[] = [];
    const batchMap = new Map<string, { batchTitle: string; proposals: SessionProposalDto[] }>();
    for (const p of visiblePending) {
      if (!p.batchId) {
        entries.push({ kind: "single", proposal: p });
        continue;
      }
      let group = batchMap.get(p.batchId);
      if (!group) {
        group = {
          batchTitle: p.batchTitle ?? "Pacote de cena do Copiloto",
          proposals: [],
        };
        batchMap.set(p.batchId, group);
        entries.push({
          kind: "batch",
          batchId: p.batchId,
          batchTitle: group.batchTitle,
          proposals: group.proposals,
        });
      }
      group.proposals.push(p);
    }
    return entries;
  }, [visiblePending]);

  if (!status || !status.liveSessionFeatureEnabled || !status.mcpAllowedForUser) {
    return null;
  }

  const isClosed = phase === "closed";
  const isReadOn = status.readEnabled && !isClosed;
  const isProposeOn = Boolean(status.proposeEnabled) && isReadOn;
  const expiryLabel = formatExpiryTime(status.expiresAt);

  async function handleToggle(patch: {
    readEnabled?: boolean;
    proposeEnabled?: boolean;
  }) {
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const updated = await gmFetch<SessionCopilotStatusDto>(
        `/api/mesa/${campaignId}/sessoes/${sessionId}/copilot`,
        {
          method: "POST",
          json: { ...patch, ttlHours: 8 },
        },
      );
      setStatus(updated);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível atualizar o Copiloto ao vivo.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleResolveSingle(
    proposalId: string,
    action: "approve" | "reject",
    confirmStale = false,
  ) {
    setBusyProposalId(proposalId);
    setError(null);
    setFeedback(null);
    try {
      await gmFetch(
        `/api/mesa/${campaignId}/sessoes/${sessionId}/copilot-proposals/${proposalId}`,
        {
          method: "POST",
          json: { action, ...(confirmStale ? { confirmStale: true } : {}) },
        },
      );
      setFeedback(
        action === "approve"
          ? "Proposta aplicada na mesa."
          : "Proposta descartada.",
      );
      await loadProposals();
      if (action === "approve") {
        onProposalApproved?.();
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Falha ao processar proposta.",
      );
      await loadProposals();
    } finally {
      setBusyProposalId(null);
    }
  }

  async function handleResolveBatch(
    batchId: string,
    proposals: SessionProposalDto[],
    action: "approve" | "reject",
    confirmStale = false,
  ) {
    setBusyProposalId(batchId);
    setError(null);
    setFeedback(null);
    const excludeProposalIds = proposals
      .filter((p) => excludedIds[p.id])
      .map((p) => p.id);
    try {
      const res = await gmFetch<{
        approvedCount: number;
        rejectedCount: number;
      }>(
        `/api/mesa/${campaignId}/sessoes/${sessionId}/copilot-proposals/batch/${batchId}`,
        {
          method: "POST",
          json: {
            action,
            ...(excludeProposalIds.length > 0 ? { excludeProposalIds } : {}),
            ...(confirmStale ? { confirmStale: true } : {}),
          },
        },
      );
      setFeedback(
        action === "approve"
          ? `Pacote aplicado (${res.approvedCount} executada(s)${res.rejectedCount > 0 ? `, ${res.rejectedCount} ignorada(s)` : ""}).`
          : `Pacote descartado (${res.rejectedCount} proposta(s)).`,
      );
      await loadProposals();
      if (action === "approve" && res.approvedCount > 0) {
        onProposalApproved?.();
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Falha ao processar pacote.",
      );
      await loadProposals();
    } finally {
      setBusyProposalId(null);
    }
  }

  function handleCopyText(text: string) {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text);
      setFeedback("Texto copiado para a área de transferência.");
    }
  }

  return (
    <div className="space-y-2 rounded-lg border border-[#3a2a1c] bg-[#1a120e] px-2.5 py-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span
            className={`inline-block h-2 w-2 rounded-full ${
              isReadOn ? "bg-emerald-400" : "bg-stone-500"
            }`}
            aria-hidden="true"
          />
          <span className="text-[11px] font-medium text-[#f3e6d0]">
            Copiloto ao vivo (Leitura):{" "}
            <span className={isReadOn ? "text-emerald-300" : "text-[#9f8a73]"}>
              {isClosed
                ? "Desligado (encerrada)"
                : isReadOn
                  ? expiryLabel
                    ? `Ativo até ${expiryLabel}`
                    : "Ativo"
                  : "Desligado"}
            </span>
          </span>
        </div>
        {!isClosed && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleToggle({ readEnabled: !isReadOn })}
            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition disabled:opacity-50 ${
              isReadOn
                ? "border-red-700/70 bg-red-950/50 text-red-200 hover:border-red-500"
                : "border-emerald-700/70 bg-emerald-950/50 text-emerald-200 hover:border-emerald-500"
            }`}
          >
            {busy ? "Salvando..." : isReadOn ? "Desligar" : "Ativar leitura"}
          </button>
        )}
      </div>

      {!isClosed && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#2d2015] pt-1.5">
          <div className="flex items-center gap-1.5">
            <span
              className={`inline-block h-2 w-2 rounded-full ${
                isProposeOn ? "bg-amber-400" : "bg-stone-600"
              }`}
              aria-hidden="true"
            />
            <span className="text-[11px] text-[#e4d5be]">
              Propostas assistidas:{" "}
              <span className={isProposeOn ? "text-amber-300" : "text-[#9f8a73]"}>
                {isProposeOn ? "Ativo (1 clique)" : "Desligado"}
              </span>
            </span>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleToggle({ proposeEnabled: !isProposeOn })}
            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition disabled:opacity-50 ${
              isProposeOn
                ? "border-amber-700/70 bg-amber-950/50 text-amber-200 hover:border-amber-500"
                : "border-[#5a422b] bg-[#241912] text-[#d6c3a9] hover:border-amber-500/70"
            }`}
          >
            {busy
              ? "Salvando..."
              : isProposeOn
                ? "Desligar propostas"
                : "Permitir propostas"}
          </button>
        </div>
      )}

      <p className="text-[10px] text-[#8f7b65]">
        {isProposeOn
          ? "O Copiloto pode sugerir ações na sua bandeja privada abaixo. Nada executa nem aparece aos jogadores sem seu clique."
          : "Somente leitura para o assistente conectado (MCP). Nunca altera a mesa nem revela dados aos jogadores."}
      </p>

      {error && <p className="text-[10px] text-red-300">{error}</p>}
      {feedback && <p className="text-[10px] text-emerald-300">{feedback}</p>}

      {trayEntries.length > 0 && (
        <div className="space-y-2 border-t border-[#3a2a1c] pt-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-amber-300">
              Fila de propostas do Copiloto ({visiblePending.length})
            </span>
            <span className="text-[10px] text-[#8f7b65]">Privado do Mestre</span>
          </div>

          {trayEntries.map((entry) => {
            if (entry.kind === "single") {
              const p = entry.proposal;
              const itemBusy = busyProposalId === p.id;
              const isReadAloud = p.command.type === "gm_read_aloud_card";
              return (
                <div
                  key={p.id}
                  className="space-y-1.5 rounded-lg border border-amber-800/50 bg-[#140f0c] p-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="text-[11px] font-semibold text-[#f3e6d0]">
                      {p.title}
                    </span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[9px] font-semibold ${
                        p.preview.publicEffect
                          ? "bg-amber-900/60 text-amber-200"
                          : "bg-purple-950/70 text-purple-200"
                      }`}
                    >
                      {p.preview.publicEffect ? "Efeito Público" : "Só Mestre"}
                    </span>
                  </div>
                  <p className="text-[10px] text-[#c9b49a]">{p.safetySummary}</p>
                  {p.preview.targetSummary && (
                    <p className="text-[10px] text-[#8f7b65]">
                      Alvo: {p.preview.targetSummary}
                    </p>
                  )}

                  {isReadAloud && p.command.type === "gm_read_aloud_card" && (
                    <div className="space-y-1 rounded border border-[#3a2a1c] bg-[#1e1610] p-2">
                      {p.command.heading && (
                        <p className="text-[10px] font-semibold text-[#f0c36a]">
                          {p.command.heading}
                        </p>
                      )}
                      <p className="whitespace-pre-line text-[11px] italic text-[#f3e6d0]">
                        {p.command.text}
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopyText(
                            p.command.type === "gm_read_aloud_card"
                              ? p.command.text
                              : "",
                          )
                        }
                        className="rounded border border-[#4a3623] px-2 py-0.5 text-[10px] text-[#d4a054] hover:border-[#f0c36a]"
                      >
                        Copiar fala
                      </button>
                    </div>
                  )}

                  {p.preview.warnings.length > 0 && (
                    <ul className="space-y-0.5 text-[10px] text-amber-300">
                      {p.preview.warnings.map((w, i) => (
                        <li key={i}>⚠ {w}</li>
                      ))}
                    </ul>
                  )}

                  {p.staleness === "stale_blocked" && (
                    <p className="rounded border border-red-800/60 bg-red-950/40 px-2 py-1 text-[10px] text-red-200">
                      Desatualizada (rev {p.baseRevision}) — peça reavaliação ao Copiloto.{" "}
                      {p.staleReason}
                    </p>
                  )}

                  {p.staleness === "soft_warn" && (
                    <p className="rounded border border-amber-700/60 bg-amber-950/30 px-2 py-1 text-[10px] text-amber-200">
                      {p.staleReason}
                    </p>
                  )}

                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {p.staleness === "fresh" && (
                      <button
                        type="button"
                        disabled={itemBusy}
                        onClick={() => void handleResolveSingle(p.id, "approve")}
                        className="rounded bg-emerald-700 px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-emerald-600 disabled:opacity-50"
                      >
                        {itemBusy
                          ? "Aplicando..."
                          : isReadAloud
                            ? "Marcar lido"
                            : "Aprovar"}
                      </button>
                    )}
                    {p.staleness === "soft_warn" && (
                      <button
                        type="button"
                        disabled={itemBusy}
                        onClick={() => void handleResolveSingle(p.id, "approve", true)}
                        className="rounded bg-amber-600 px-2.5 py-1 text-[10px] font-semibold text-[#140f0c] hover:bg-amber-500 disabled:opacity-50"
                      >
                        {itemBusy ? "Aplicando..." : "Mesa avançou — confirmar mesmo assim"}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={itemBusy}
                      onClick={() => void handleResolveSingle(p.id, "reject")}
                      className="rounded border border-[#3a2a1c] px-2.5 py-1 text-[10px] text-[#b9a48a] hover:text-white disabled:opacity-50"
                    >
                      Descartar
                    </button>
                  </div>
                </div>
              );
            }

            // Pacote correlacionado (batchId)
            const batchBusy = busyProposalId === entry.batchId;
            const selected = entry.proposals.filter((p) => !excludedIds[p.id]);
            const hasBlocked = selected.some((p) => p.staleness === "stale_blocked");
            const hasSoftWarn =
              !hasBlocked && selected.some((p) => p.staleness === "soft_warn");

            return (
              <div
                key={entry.batchId}
                className="space-y-1.5 rounded-lg border border-amber-700/60 bg-[#140f0c] p-2"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-semibold text-[#f0c36a]">
                    Pacote: {entry.batchTitle}
                  </span>
                  <span className="text-[10px] text-[#9f8a73]">
                    {selected.length}/{entry.proposals.length} selecionada(s)
                  </span>
                </div>

                <div className="space-y-1">
                  {entry.proposals.map((p) => {
                    const checked = !excludedIds[p.id];
                    return (
                      <label
                        key={p.id}
                        className="flex items-start gap-1.5 rounded border border-[#2d2015] bg-[#1a120e] p-1.5"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setExcludedIds((prev) => ({
                              ...prev,
                              [p.id]: !prev[p.id],
                            }))
                          }
                          className="mt-0.5 accent-amber-500"
                        />
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex flex-wrap items-center justify-between gap-1">
                            <span className="text-[10px] font-medium text-[#f3e6d0]">
                              {p.title}
                            </span>
                            <span
                              className={`rounded-full px-1.5 py-0.2 text-[9px] ${
                                p.preview.publicEffect
                                  ? "bg-amber-900/60 text-amber-200"
                                  : "bg-purple-950/70 text-purple-200"
                              }`}
                            >
                              {p.preview.publicEffect ? "Público" : "Só Mestre"}
                            </span>
                          </div>
                          <p className="text-[10px] text-[#b9a48a]">{p.safetySummary}</p>
                          {p.staleness === "stale_blocked" && (
                            <p className="text-[10px] text-red-300">
                              Desatualizada — desmarque ou peça reavaliação.
                            </p>
                          )}
                        </div>
                      </label>
                    );
                  })}
                </div>

                {hasBlocked && (
                  <p className="rounded border border-red-800/60 bg-red-950/40 px-2 py-1 text-[10px] text-red-200">
                    Um ou mais itens selecionados ficaram desatualizados após avanço da mesa.
                  </p>
                )}

                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {!hasBlocked && selected.length > 0 && (
                    <button
                      type="button"
                      disabled={batchBusy}
                      onClick={() =>
                        void handleResolveBatch(
                          entry.batchId,
                          entry.proposals,
                          "approve",
                          hasSoftWarn,
                        )
                      }
                      className={`rounded px-2.5 py-1 text-[10px] font-semibold disabled:opacity-50 ${
                        hasSoftWarn
                          ? "bg-amber-600 text-[#140f0c] hover:bg-amber-500"
                          : "bg-emerald-700 text-white hover:bg-emerald-600"
                      }`}
                    >
                      {batchBusy
                        ? "Aplicando pacote..."
                        : hasSoftWarn
                          ? `Confirmar pacote mesmo assim (${selected.length})`
                          : `Aprovar pacote (${selected.length})`}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={batchBusy}
                    onClick={() =>
                      void handleResolveBatch(entry.batchId, entry.proposals, "reject")
                    }
                    className="rounded border border-[#3a2a1c] px-2.5 py-1 text-[10px] text-[#b9a48a] hover:text-white disabled:opacity-50"
                  >
                    Descartar pacote
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
