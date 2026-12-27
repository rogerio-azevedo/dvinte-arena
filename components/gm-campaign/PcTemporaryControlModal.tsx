"use client";

import { useState } from "react";
import {
  DEFAULT_GM_PC_RESOURCE_PERMISSIONS,
  PC_AI_TACTIC_LABELS,
  PC_LEASE_SCOPE_LABELS,
  PC_RESOURCE_LABELS,
  type GmCampaignAbsencePolicy,
  type GmMemberAbsencePreference,
  type GmPcLeaseScopeKind,
  type GmPcResourcePermissions,
  type GmPcTacticalPosture,
} from "@/lib/game/gm-campaign/pc-control";

export interface AuthorizedAbsentPcCopilotClientOption {
  clientId: string;
  clientName: string;
  grantId: string;
  expiresAt: string;
}

export interface PcTemporaryControlModalProps {
  heroId: string;
  heroName: string;
  ownerAlias: string;
  campaignPolicy: GmCampaignAbsencePolicy;
  ownerPreference: GmMemberAbsencePreference;
  absentPcCopilotEnabled?: boolean;
  authorizedAbsentPcClients?: readonly AuthorizedAbsentPcCopilotClientOption[];
  isPendingAoo?: boolean;
  busy?: boolean;
  onConfirm: (payload: {
    combatantId: string;
    controller: "gm_manual" | "game_ai" | "copilot";
    authorizedClientId?: string;
    reason: string;
    scopeKind: GmPcLeaseScopeKind;
    maxRoundsCount?: number;
    aiTactic: GmPcTacticalPosture;
    allowedResources: GmPcResourcePermissions;
  }) => Promise<void>;
  onClose: () => void;
}

export function PcTemporaryControlModal({
  heroId,
  heroName,
  ownerAlias,
  campaignPolicy,
  ownerPreference,
  absentPcCopilotEnabled = false,
  authorizedAbsentPcClients = [],
  isPendingAoo = false,
  busy = false,
  onConfirm,
  onClose,
}: PcTemporaryControlModalProps) {
  const canManual = campaignPolicy.allowGmManual && ownerPreference.allowGmManual;
  const canAi = campaignPolicy.allowLocalAi && ownerPreference.allowLocalAi;
  const canCopilot =
    absentPcCopilotEnabled &&
    campaignPolicy.allowExternalCopilot &&
    ownerPreference.allowExternalCopilot &&
    authorizedAbsentPcClients.length > 0;

  const [controller, setController] = useState<"gm_manual" | "game_ai" | "copilot">(
    canManual ? "gm_manual" : canAi ? "game_ai" : canCopilot ? "copilot" : "gm_manual",
  );
  const [authorizedClientId, setAuthorizedClientId] = useState(
    authorizedAbsentPcClients[0]?.clientId ?? "",
  );
  const effectiveAuthorizedClientId =
    authorizedAbsentPcClients.some((c) => c.clientId === authorizedClientId)
      ? authorizedClientId
      : (authorizedAbsentPcClients[0]?.clientId ?? "");
  const [reason, setReason] = useState(
    isPendingAoo
      ? `${ownerAlias} ausente durante reação (AoO)`
      : `${ownerAlias} ausente na rodada atual`,
  );
  const [scopeKind, setScopeKind] = useState<GmPcLeaseScopeKind>("single_turn");
  const [maxRoundsCount, setMaxRoundsCount] = useState(2);
  const [aiTactic, setAiTactic] = useState<GmPcTacticalPosture>(
    ownerPreference.preferredAiTactic ?? "balanced",
  );
  const [resources, setResources] = useState<GmPcResourcePermissions>({
    ...DEFAULT_GM_PC_RESOURCE_PERMISSIONS,
  });
  const [localError, setLocalError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!reason.trim() || reason.trim().length < 3) {
      setLocalError("Informe o motivo da assunção temporária (mínimo 3 caracteres).");
      return;
    }
    if (controller === "gm_manual" && !canManual) {
      setLocalError("Modo Manual — Mestre não está autorizado para este jogador.");
      return;
    }
    if (controller === "game_ai" && !canAi) {
      setLocalError("Modo Automático — IA local não está autorizado para este jogador.");
      return;
    }
    if (controller === "copilot") {
      if (!canCopilot) {
        setLocalError(
          "Copiloto MCP (1 turno) exige recurso habilitado, política da campanha, consentimento prévio do dono e cliente OAuth autorizado.",
        );
        return;
      }
      if (!effectiveAuthorizedClientId) {
        setLocalError("Selecione explicitamente o cliente OAuth autorizado do Copiloto.");
        return;
      }
    }
    setLocalError(null);
    try {
      const effectiveScope: GmPcLeaseScopeKind =
        controller === "copilot" ? "single_turn" : scopeKind;
      await onConfirm({
        combatantId: heroId,
        controller,
        ...(controller === "copilot" ? { authorizedClientId: effectiveAuthorizedClientId } : {}),
        reason: reason.trim(),
        scopeKind: effectiveScope,
        ...(effectiveScope === "max_rounds" ? { maxRoundsCount } : {}),
        aiTactic,
        allowedResources: resources,
      });
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : "Não foi possível ativar o controle temporário.",
      );
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3"
      role="dialog"
      aria-modal="true"
      aria-label={`Assumir controle temporário de ${heroName}`}
    >
      <div className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#d4a054]/60 bg-[#1a120e] p-5 text-xs text-[#f3e6d0] shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-[#3a2a1c] pb-3">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-300">
              Controle Temporário · Jogador Ausente
            </p>
            <h3 className="mt-0.5 text-base font-semibold text-[#f0c36a]">
              Assumir {heroName}
            </h3>
            <p className="mt-0.5 text-[11px] text-[#b9a48a]">
              Dono: <strong className="text-[#f3e6d0]">{ownerAlias}</strong> ·{" "}
              <span className="rounded-full border border-amber-700/60 bg-amber-950/50 px-1.5 py-0.5 text-[10px] text-amber-200">
                Ausente confirmado
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#3a2a1c] px-2 py-1 text-xs text-[#b9a48a] hover:text-white"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {/* Modo de controle */}
          <div className="space-y-1.5">
            <p className="font-semibold text-[#d4a054]">Modo de controle</p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={!canManual}
                onClick={() => setController("gm_manual")}
                className={`rounded-xl border p-2.5 text-left transition disabled:cursor-not-allowed disabled:opacity-45 ${
                  controller === "gm_manual"
                    ? "border-[#c45c26] bg-[#2e1b12] text-[#f3e6d0]"
                    : "border-[#3a2a1c] bg-[#140f0c] text-[#b9a48a]"
                }`}
              >
                <p className="font-semibold text-[#f0c36a]">Manual — Mestre</p>
                <p className="mt-0.5 text-[10px]">
                  {canManual
                    ? "Você escolhe ações D&D legais diretamente no tabuleiro."
                    : "Não autorizado pela política ou pelo jogador."}
                </p>
              </button>
              <button
                type="button"
                disabled={!canAi}
                onClick={() => setController("game_ai")}
                className={`rounded-xl border p-2.5 text-left transition disabled:cursor-not-allowed disabled:opacity-45 ${
                  controller === "game_ai"
                    ? "border-sky-500 bg-sky-950/50 text-[#f3e6d0]"
                    : "border-[#3a2a1c] bg-[#140f0c] text-[#b9a48a]"
                }`}
              >
                <p className="font-semibold text-sky-300">Automático — IA local</p>
                <p className="mt-0.5 text-[10px]">
                  {canAi
                    ? "O motor do DVinte joga dentro da política conservadora."
                    : "Não autorizado pela política ou pelo jogador."}
                </p>
              </button>
              {absentPcCopilotEnabled && (
                <button
                  type="button"
                  disabled={!canCopilot}
                  onClick={() => {
                    setController("copilot");
                    setScopeKind("single_turn");
                  }}
                  className={`col-span-2 rounded-xl border p-2.5 text-left transition disabled:cursor-not-allowed disabled:opacity-45 ${
                    controller === "copilot"
                      ? "border-violet-400 bg-violet-950/45 text-[#f3e6d0]"
                      : "border-[#3a2a1c] bg-[#140f0c] text-[#b9a48a]"
                  }`}
                >
                  <p className="font-semibold text-violet-300">Copiloto MCP (1 turno)</p>
                  <p className="mt-0.5 text-[10px]">
                    {canCopilot
                      ? "Concede exatamente 1 turno ao cliente OAuth autorizado (percepção estrita do personagem)."
                      : "Requer política da campanha, consentimento prévio do dono e cliente OAuth com escopo session:combat:delegate:absent-player."}
                  </p>
                </button>
              )}
            </div>
          </div>

          {/* Cliente OAuth quando Copiloto MCP */}
          {controller === "copilot" && (
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-violet-300">
                Cliente OAuth autorizado (obrigatório) *
              </span>
              <select
                value={effectiveAuthorizedClientId}
                onChange={(e) => setAuthorizedClientId(e.target.value)}
                className="rounded-lg border border-violet-700/60 bg-[#140f0c] px-2.5 py-2 text-xs text-[#f3e6d0]"
              >
                {authorizedAbsentPcClients.map((client) => (
                  <option key={client.clientId} value={client.clientId}>
                    {client.clientName}
                  </option>
                ))}
              </select>
            </label>
          )}

          {/* Tática da IA quando game_ai */}
          {controller === "game_ai" && (
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-[#d4a054]">Tática da IA local</span>
              <select
                value={aiTactic}
                onChange={(e) => setAiTactic(e.target.value as GmPcTacticalPosture)}
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-2 text-xs text-[#f3e6d0]"
              >
                {(Object.keys(PC_AI_TACTIC_LABELS) as GmPcTacticalPosture[]).map((t) => (
                  <option key={t} value={t}>
                    {PC_AI_TACTIC_LABELS[t]}
                  </option>
                ))}
              </select>
            </label>
          )}

          {/* Escopo */}
          <div className="space-y-1.5">
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-[#d4a054]">Duração / Escopo</span>
              <select
                disabled={controller === "copilot"}
                value={controller === "copilot" ? "single_turn" : scopeKind}
                onChange={(e) => setScopeKind(e.target.value as GmPcLeaseScopeKind)}
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-2 text-xs text-[#f3e6d0] disabled:opacity-70"
              >
                {(Object.keys(PC_LEASE_SCOPE_LABELS) as GmPcLeaseScopeKind[]).map((sk) => (
                  <option key={sk} value={sk}>
                    {PC_LEASE_SCOPE_LABELS[sk]}
                    {sk === "single_turn" ? " (padrão)" : ""}
                  </option>
                ))}
              </select>
            </label>
            {scopeKind === "max_rounds" && (
              <label className="flex items-center gap-2 text-[11px] text-[#d6c3a9]">
                <span>Número de rodadas (1–10):</span>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={maxRoundsCount}
                  onChange={(e) =>
                    setMaxRoundsCount(Math.max(1, Math.min(10, Number(e.target.value) || 1)))
                  }
                  className="w-16 rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-xs text-[#f3e6d0]"
                />
              </label>
            )}
          </div>

          {/* Motivo auditável */}
          <label className="flex flex-col gap-1">
            <span className="font-semibold text-[#d4a054]">Motivo (registrado na auditoria) *</span>
            <input
              required
              minLength={3}
              maxLength={240}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Ex.: Jogador caiu da chamada durante a rodada 2"
              className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-2 text-xs text-[#f3e6d0]"
            />
          </label>

          {/* Política de recursos */}
          <div className="space-y-2 rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3">
            <p className="font-semibold text-[#f0c36a]">Política de recursos permitidos</p>
            <p className="text-[11px] text-[#b9a48a]">
              <strong>Padrão conservador (sempre ativo):</strong> movimento, passo de 1,5 m, ataques
              básicos, defesa total, retirada, manobras sem consumo e estabilizar. Nunca troca
              equipamento permanente nem transfere itens/loot.
            </p>
            <div className="space-y-1.5 border-t border-[#2b1f16] pt-2">
              {(
                [
                  ["allowConsumables", "consumables"],
                  ["allowSpellSlots", "spell_slots"],
                  ["allowDailyAbilities", "daily_abilities"],
                  ["allowArtifactPowers", "artifact_powers"],
                ] as const
              ).map(([field, resKey]) => {
                const allowedByOwner = ownerPreference.resources[field];
                return (
                  <label
                    key={field}
                    className={`flex items-center justify-between gap-2 text-[11px] ${
                      allowedByOwner ? "text-[#e6d7be]" : "text-[#7a6957]"
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        disabled={!allowedByOwner}
                        checked={allowedByOwner && resources[field]}
                        onChange={(e) =>
                          setResources((prev) => ({ ...prev, [field]: e.target.checked }))
                        }
                        className="accent-[#c45c26]"
                      />
                      {PC_RESOURCE_LABELS[resKey]}
                    </span>
                    {!allowedByOwner && (
                      <span className="text-[10px] text-[#8f7b65]">Bloqueado pelo jogador</span>
                    )}
                  </label>
                );
              })}
            </div>
          </div>

          {/* Retorno automático + dica de ensaio */}
          <div className="space-y-1 rounded-xl border border-emerald-900/50 bg-emerald-950/25 p-2.5 text-[11px] text-emerald-200">
            <p>
              <strong>No retorno do jogador:</strong> assim que {ownerAlias} restabelecer presença
              real na mesa, o controle retorna automaticamente antes da próxima ação, preservando
              ações já resolvidas. A posse da ficha nunca é alterada.
            </p>
            <p className="text-[10px] text-[#b9a48a]">
              Quer testar encontros sozinho sem alterar a campanha? Use{" "}
              <strong>Encontros &amp; Ensaio (Simulação isolada)</strong>.
            </p>
          </div>

          {localError && (
            <p className="rounded-lg border border-red-700/60 bg-red-950/40 px-3 py-2 text-[11px] text-red-200">
              {localError}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#3a2a1c] px-3.5 py-2 text-xs text-[#b9a48a] hover:text-white"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy || (!canManual && !canAi && !canCopilot)}
              className="rounded-lg bg-[#c45c26] px-4 py-2 text-xs font-semibold text-white hover:bg-[#d9692f] disabled:opacity-50"
            >
              {busy ? "Ativando..." : "Confirmar controle temporário"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
