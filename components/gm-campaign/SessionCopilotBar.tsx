"use client";

import { useEffect, useState } from "react";
import type { GmSessionPhase } from "@/lib/game/gm-campaign/types";
import { gmFetch } from "./client-api";

interface SessionCopilotStatusDto {
  liveSessionFeatureEnabled: boolean;
  mcpAllowedForUser: boolean;
  sessionId: string;
  campaignId: string;
  phase: GmSessionPhase;
  readEnabled: boolean;
  enabledAt: string | null;
  expiresAt: string | null;
}

interface SessionCopilotBarProps {
  campaignId: string;
  sessionId: string;
  phase: GmSessionPhase;
}

function formatExpiryTime(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

export function SessionCopilotBar({
  campaignId,
  sessionId,
  phase,
}: SessionCopilotBarProps) {
  const [status, setStatus] = useState<SessionCopilotStatusDto | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  if (!status || !status.liveSessionFeatureEnabled || !status.mcpAllowedForUser) {
    return null;
  }

  const isClosed = phase === "closed";
  const isOn = status.readEnabled && !isClosed;
  const expiryLabel = formatExpiryTime(status.expiresAt);

  async function handleToggle(nextEnabled: boolean) {
    setBusy(true);
    setError(null);
    try {
      const updated = await gmFetch<SessionCopilotStatusDto>(
        `/api/mesa/${campaignId}/sessoes/${sessionId}/copilot`,
        {
          method: "POST",
          json: { readEnabled: nextEnabled, ttlHours: 8 },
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

  return (
    <div className="space-y-1 rounded-lg border border-[#3a2a1c] bg-[#1a120e] px-2.5 py-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span
            className={`inline-block h-2 w-2 rounded-full ${
              isOn ? "bg-emerald-400" : "bg-stone-500"
            }`}
            aria-hidden="true"
          />
          <span className="text-[11px] font-medium text-[#f3e6d0]">
            Copiloto ao vivo (Leitura):{" "}
            <span className={isOn ? "text-emerald-300" : "text-[#9f8a73]"}>
              {isClosed
                ? "Desligado (encerrada)"
                : isOn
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
            onClick={() => void handleToggle(!isOn)}
            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition disabled:opacity-50 ${
              isOn
                ? "border-red-700/70 bg-red-950/50 text-red-200 hover:border-red-500"
                : "border-emerald-700/70 bg-emerald-950/50 text-emerald-200 hover:border-emerald-500"
            }`}
          >
            {busy ? "Salvando..." : isOn ? "Desligar" : "Ativar leitura"}
          </button>
        )}
      </div>
      <p className="text-[10px] text-[#8f7b65]">
        Somente leitura para o assistente conectado (MCP). Nunca altera a mesa nem revela dados aos jogadores.
      </p>
      {error && <p className="text-[10px] text-red-300">{error}</p>}
    </div>
  );
}
