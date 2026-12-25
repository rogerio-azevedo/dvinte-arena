"use client";

import { useEffect, useMemo, useState } from "react";
import type { PrestigeAlignmentConflict } from "@/lib/game/alignment";
import type {
  GmHeroBindingArtifactsPolicy,
  HeroBindingPreviewResult,
} from "@/lib/game/gm-campaign/hero-binding";
import { ALIGNMENT_LABEL } from "@/lib/game/labels";
import type { GmRosterHero } from "@/lib/game/gm-campaign/organizer";
import { formatCp } from "@/lib/game/shop";
import { GmApiClientError, gmFetch, newIdempotencyKey } from "./client-api";
import { safeRaceName, type CampaignJoinedMember } from "./RosterHeroDetailDrawer";

export type HeroBindingModalMode = "bind" | "invite" | "unlink";

interface HeroBindingModalProps {
  campaignId: string;
  mode: HeroBindingModalMode;
  playerMembers: CampaignJoinedMember[];
  eligibleRoster: GmRosterHero[];
  initialUserId?: string;
  initialRosterId?: string;
  onClose: () => void;
  onCompleted: (message: string) => Promise<void>;
}

interface CreatedBindingInvite {
  inviteId: string;
  token: string;
  acceptPath: string;
  expiresAt: string;
  intendedAlias: string;
  rosterName: string;
  previousHeroName: string | null;
}

export function HeroBindingModal({
  campaignId,
  mode,
  playerMembers,
  eligibleRoster,
  initialUserId,
  initialRosterId,
  onClose,
  onCompleted,
}: HeroBindingModalProps) {
  const [targetUserId, setTargetUserId] = useState(
    initialUserId && playerMembers.some((m) => m.userId === initialUserId)
      ? initialUserId
      : playerMembers[0]?.userId ?? "",
  );
  const [rosterId, setRosterId] = useState(
    initialRosterId && eligibleRoster.some((r) => r.id === initialRosterId)
      ? initialRosterId
      : eligibleRoster[0]?.id ?? "",
  );
  const [preservePrevious, setPreservePrevious] = useState(true);
  const [artifactsPolicy, setArtifactsPolicy] =
    useState<GmHeroBindingArtifactsPolicy>("block");
  const [expiresInHours, setExpiresInHours] = useState(72);
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);

  const [previewState, setPreviewState] = useState<{
    key: string;
    data: HeroBindingPreviewResult | null;
    error: string | null;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [repairBusy, setRepairBusy] = useState(false);
  const [exceptionBusy, setExceptionBusy] = useState(false);
  const [exceptionReason, setExceptionReason] = useState("");
  const [exceptionFeedback, setExceptionFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [repairFeedback, setRepairFeedback] = useState<string | null>(null);
  const [unlinkNeedsArtifactDecision, setUnlinkNeedsArtifactDecision] = useState(false);
  const [unlinkOrphanedRunsCount, setUnlinkOrphanedRunsCount] = useState(0);
  const [previewNonce, setPreviewNonce] = useState(0);
  const [createdInvite, setCreatedInvite] = useState<CreatedBindingInvite | null>(null);
  const [copied, setCopied] = useState(false);

  const selectedMember = useMemo(
    () => playerMembers.find((m) => m.userId === targetUserId) ?? null,
    [playerMembers, targetUserId],
  );
  const previewKey =
    mode === "unlink" || !targetUserId || !rosterId
      ? null
      : `${targetUserId}:${rosterId}:${previewNonce}`;
  const preview = previewKey && previewState?.key === previewKey ? previewState.data : null;
  const previewError = previewKey && previewState?.key === previewKey ? previewState.error : null;
  const loadingPreview = Boolean(previewKey && previewState?.key !== previewKey);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  useEffect(() => {
    if (!previewKey) return;
    let active = true;
    gmFetch<HeroBindingPreviewResult>(`/api/mesa/${campaignId}/hero-binding`, {
      method: "POST",
      json: {
        action: "preview",
        targetUserId,
        rosterId,
      },
    })
      .then((res) => {
        if (!active) return;
        setPreviewState({ key: previewKey, data: res, error: null });
      })
      .catch((err) => {
        if (!active) return;
        setPreviewState({
          key: previewKey,
          data: null,
          error:
            err instanceof Error
              ? err.message
              : "Falha ao carregar prévia de vinculação.",
        });
      });
    return () => {
      active = false;
    };
  }, [campaignId, previewKey, targetUserId, rosterId]);

  const artifactDecisionPending =
    mode === "unlink"
      ? unlinkNeedsArtifactDecision && artifactsPolicy === "block"
      : Boolean(preview?.requiresArtifactDecision && artifactsPolicy === "block");

  async function handleRepairOrphanedRuns() {
    if (repairBusy || busy) return;
    setRepairBusy(true);
    setError(null);
    setRepairFeedback(null);
    try {
      const res = await gmFetch<{
        ok: true;
        repairedCount: number;
        clearedStaleSessionPointersCount: number;
      }>(`/api/mesa/${campaignId}/hero-binding`, {
        method: "POST",
        json: {
          action: "repair_orphaned_runs",
          reason: "Reparo solicitado pelo Mestre na tela de vínculo após sessão encerrada.",
          idempotencyKey: newIdempotencyKey("repair_orphan"),
        },
      });
      setUnlinkOrphanedRunsCount(0);
      setRepairFeedback(
        res.repairedCount > 0
          ? `${res.repairedCount} encontro(s) órfão(s) de sessão já encerrada finalizado(s) com auditoria (desfecho custom, sem recompensa).`
          : "Nenhum encontro órfão pendente em sessões encerradas.",
      );
      setPreviewNonce((n) => n + 1);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Falha ao reparar encontro órfão de sessão encerrada.",
      );
    } finally {
      setRepairBusy(false);
    }
  }

  async function handleGrantAlignmentException(conflict: PrestigeAlignmentConflict) {
    if (!preview || exceptionBusy || busy) return;
    const trimmedReason = exceptionReason.trim();
    if (trimmedReason.length < 5) {
      setError("Informe um motivo com pelo menos 5 caracteres para autorizar a exceção individual.");
      return;
    }
    setExceptionBusy(true);
    setError(null);
    setExceptionFeedback(null);
    try {
      await gmFetch(`/api/mesa/${campaignId}/hero-binding`, {
        method: "POST",
        json: {
          action: "grant_alignment_exception",
          targetUserId: preview.member.userId,
          rosterId: preview.targetRoster.id,
          prestigeClassId: conflict.prestigeClassId,
          allowedAlignment: conflict.actualAlignment,
          expectedRosterRevision: preview.targetRoster.revision,
          ...(preview.targetRoster.sheetHash
            ? { expectedSheetHash: preview.targetRoster.sheetHash }
            : {}),
          reason: trimmedReason,
          idempotencyKey: newIdempotencyKey("align_ex"),
        },
      });
      setExceptionReason("");
      setExceptionFeedback(
        `Exceção individual concedida pelo Mestre para ${conflict.prestigeClassName} (${conflict.actualAlignment}) nesta campanha e revisão.`,
      );
      setPreviewNonce((n) => n + 1);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Falha ao conceder exceção individual de tendência.",
      );
    } finally {
      setExceptionBusy(false);
    }
  }

  async function handleRevokeAlignmentException(exceptionId: string, label: string) {
    if (exceptionBusy || busy) return;
    setExceptionBusy(true);
    setError(null);
    setExceptionFeedback(null);
    try {
      await gmFetch(`/api/mesa/${campaignId}/hero-binding`, {
        method: "POST",
        json: {
          action: "revoke_alignment_exception",
          exceptionId,
          reason: "Revogada pelo Mestre na tela de vínculo.",
          idempotencyKey: newIdempotencyKey("align_rev"),
        },
      });
      setConfirmed(false);
      setExceptionFeedback(`Exceção individual revogada (${label}).`);
      setPreviewNonce((n) => n + 1);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Falha ao revogar exceção individual de tendência.",
      );
    } finally {
      setExceptionBusy(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!confirmed || busy) return;
    setBusy(true);
    setError(null);

    try {
      if (mode === "unlink") {
        if (!selectedMember?.hero) {
          setError("Este membro não possui ficha ativa para desvincular.");
          setBusy(false);
          return;
        }
        await gmFetch(`/api/mesa/${campaignId}/hero-binding`, {
          method: "POST",
          json: {
            action: "unlink",
            targetUserId: selectedMember.userId,
            expectedActiveHeroId: selectedMember.hero.id,
            expectedActiveHeroRevision: selectedMember.hero.revision ?? 1,
            preserveAsRoster: preservePrevious,
            previousHeroArtifactsPolicy: artifactsPolicy,
            confirmUnlink: true,
            reason: reason.trim() || undefined,
            idempotencyKey: newIdempotencyKey("unlink"),
          },
        });
        await onCompleted(
          `${selectedMember.hero.name} foi desvinculado do elenco ativo de ${selectedMember.alias}. Conta, participação, ficha global e histórico permanecem intactos.`,
        );
        onClose();
        return;
      }

      if (!preview || !preview.canProceed) {
        setError("Resolva os bloqueios indicados antes de confirmar.");
        setBusy(false);
        return;
      }

      if (mode === "bind") {
        await gmFetch(`/api/mesa/${campaignId}/hero-binding`, {
          method: "POST",
          json: {
            action: "bind",
            targetUserId: preview.member.userId,
            rosterId: preview.targetRoster.id,
            expectedRosterRevision: preview.targetRoster.revision,
            expectedActiveHeroId: preview.currentHero?.id ?? null,
            expectedActiveHeroRevision: preview.currentHero?.revision ?? null,
            preservePreviousHeroAsRoster: preservePrevious,
            previousHeroArtifactsPolicy: artifactsPolicy,
            confirmReplacement: true,
            reason: reason.trim() || undefined,
            idempotencyKey: newIdempotencyKey("bind"),
          },
        });
        await onCompleted(
          `${preview.targetRoster.name} foi vinculado a ${preview.member.alias} nesta campanha.`,
        );
        onClose();
        return;
      }

      // mode === "invite"
      const created = await gmFetch<CreatedBindingInvite>(
        `/api/mesa/${campaignId}/hero-binding/invites`,
        {
          method: "POST",
          json: {
            targetUserId: preview.member.userId,
            rosterId: preview.targetRoster.id,
            expectedRosterRevision: preview.targetRoster.revision,
            expectedActiveHeroId: preview.currentHero?.id ?? null,
            expectedActiveHeroRevision: preview.currentHero?.revision ?? null,
            preservePreviousHeroAsRoster: preservePrevious,
            previousHeroArtifactsPolicy: artifactsPolicy,
            expiresInHours,
            idempotencyKey: newIdempotencyKey("binv"),
          },
        },
      );
      setCreatedInvite(created);
      await onCompleted(
        `Convite de vinculação gerado para ${created.intendedAlias} (${created.rosterName}). Encaminhe o link manualmente ao jogador.`,
      );
    } catch (err) {
      if (err instanceof GmApiClientError && err.status === 409) {
        if (err.message.toLowerCase().includes("artefato")) {
          setUnlinkNeedsArtifactDecision(true);
        }
        const details = err.details as { orphanedClosedSessionRunsCount?: number } | undefined;
        if (err.code === "ACTIVE_ENCOUNTER_RUN" && (details?.orphanedClosedSessionRunsCount ?? 0) > 0) {
          setUnlinkOrphanedRunsCount(details?.orphanedClosedSessionRunsCount ?? 0);
        }
      }
      setError(err instanceof Error ? err.message : "Falha ao executar operação.");
    } finally {
      setBusy(false);
    }
  }

  const title =
    mode === "unlink"
      ? "Desvincular ficha do elenco ativo"
      : mode === "invite"
        ? "Gerar convite de vinculação"
        : "Vincular ficha pré-cadastrada ao jogador";

  const fullInviteUrl =
    createdInvite && typeof window !== "undefined"
      ? `${window.location.origin}${createdInvite.acceptPath}`
      : createdInvite?.acceptPath ?? "";

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-4"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-2xl border border-[#4a3624] bg-[#1c140f] p-5 text-xs text-[#e6d7be] shadow-2xl sm:rounded-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#3a2a1c] pb-3">
          <div>
            <h2 className="text-base font-semibold text-[#f0c36a]">{title}</h2>
            <p className="mt-0.5 text-[11px] text-[#b9a48a]">
              {mode === "unlink"
                ? "Remove a ficha apenas do elenco ativo desta campanha — nunca exclui conta, participação, personagem global ou histórico."
                : mode === "invite"
                  ? "Link pessoal de uso único para um membro ativo aceitar a substituição da própria ficha nesta campanha."
                  : "Operação transacional exclusiva do Mestre: aplica a ficha pré-cadastrada mantendo histórico e outras campanhas isoladas."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar modal"
            className="rounded-lg border border-[#3a2a1c] px-2.5 py-1 text-xs text-[#b9a48a] hover:text-[#f3e6d0]"
          >
            ✕
          </button>
        </div>

        {createdInvite ? (
          <div className="mt-4 space-y-4">
            <div className="space-y-2 rounded-xl border border-emerald-700/60 bg-emerald-950/30 p-4">
              <p className="text-xs font-semibold text-emerald-200">
                Link exclusivo gerado para {createdInvite.intendedAlias}
              </p>
              <p className="text-[11px] text-[#d6c3a9]">
                Ficha alvo: <strong>{createdInvite.rosterName}</strong>
                {createdInvite.previousHeroName
                  ? ` (substitui ${createdInvite.previousHeroName} no elenco ativo)`
                  : ""}
                . Expira em {new Date(createdInvite.expiresAt).toLocaleString("pt-BR")}.
              </p>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  readOnly
                  aria-label="Link de convite de vinculação"
                  value={fullInviteUrl}
                  className="min-w-0 flex-1 rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-[11px] text-[#f3e6d0]"
                />
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(fullInviteUrl);
                    setCopied(true);
                  }}
                  className="rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-600"
                >
                  {copied ? "Copiado!" : "Copiar link"}
                </button>
              </div>
              <p className="text-[11px] text-amber-200">
                Este link não é enviado automaticamente e só é exibido agora. Encaminhe diretamente
                ao jogador; apenas a conta autenticada de {createdInvite.intendedAlias} poderá aceitá-lo.
              </p>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg bg-[#c45c26] px-4 py-2 text-xs font-semibold text-white hover:bg-[#d9692f]"
              >
                Concluir
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            {(error || previewError) && (
              <div className="rounded-xl border border-red-700/60 bg-red-950/40 px-3.5 py-2.5 text-xs text-red-200">
                {error ?? previewError}
              </div>
            )}

            {mode === "unlink" ? (
              selectedMember?.hero ? (
                <div className="space-y-3">
                  <div className="rounded-xl border border-amber-700/50 bg-[#16100c] p-3.5 space-y-1">
                    <p className="text-[11px] uppercase tracking-wider text-[#d4a054]">
                      Ficha que sairá do elenco ativo
                    </p>
                    <p className="text-sm font-semibold text-[#f3e6d0]">
                      {selectedMember.hero.name} (Nv {selectedMember.hero.level})
                    </p>
                    <p className="text-[11px] text-[#b9a48a]">
                      Jogador ativo: <strong className="text-[#f3e6d0]">{selectedMember.alias}</strong>
                    </p>
                  </div>

                  <div className="rounded-xl border border-[#3a2a1c] bg-[#16100c] p-3 text-[11px] text-[#b9a48a] space-y-1">
                    <p className="font-semibold text-[#f0c36a]">O que será preservado:</p>
                    <ul className="list-disc space-y-0.5 pl-4">
                      <li>Conta e participação ativa de {selectedMember.alias} nesta campanha.</li>
                      <li>Ficha global do personagem e todas as outras campanhas do jogador.</li>
                      <li>Histórico de sessões, combates, recompensas e artefatos anteriores.</li>
                      <li>
                        {selectedMember.alias} ficará no estado transitório{" "}
                        <strong>Sem ficha vinculada</strong> até receber uma nova ficha.
                      </li>
                    </ul>
                  </div>

                  {unlinkOrphanedRunsCount > 0 && (
                    <div className="space-y-2 rounded-xl border border-amber-700/60 bg-amber-950/35 p-3 text-xs text-amber-200">
                      <p>
                        Detectado(s) <strong>{unlinkOrphanedRunsCount}</strong> encontro(s) órfão(s)
                        preso(s) em sessão já encerrada (bug legado). O reparo auditado finaliza
                        somente encontros de sessões comprovadamente fechadas com desfecho{" "}
                        <code>custom</code>, preservando histórico e sem recompensa automática.
                      </p>
                      <button
                        type="button"
                        disabled={repairBusy || busy}
                        onClick={() => void handleRepairOrphanedRuns()}
                        className="rounded-lg border border-amber-400/70 bg-amber-900/50 px-3 py-1.5 text-xs font-semibold text-amber-100 hover:bg-amber-900/80 disabled:opacity-50"
                      >
                        {repairBusy
                          ? "Reparando..."
                          : "Reparar encontro órfão de sessão encerrada"}
                      </button>
                    </div>
                  )}

                  {repairFeedback && (
                    <div className="rounded-xl border border-emerald-700/60 bg-emerald-950/40 p-3 text-xs text-emerald-200">
                      {repairFeedback}
                    </div>
                  )}

                  {unlinkNeedsArtifactDecision && (
                    <label className="flex flex-col gap-1 text-xs text-amber-200">
                      Decisão obrigatória sobre artefatos portados por {selectedMember.hero.name}
                      <select
                        value={artifactsPolicy}
                        onChange={(e) =>
                          setArtifactsPolicy(e.target.value as GmHeroBindingArtifactsPolicy)
                        }
                        className="rounded-lg border border-amber-700/60 bg-[#140f0c] px-2.5 py-2 text-xs text-[#f3e6d0]"
                      >
                        <option value="block">Selecione uma opção...</option>
                        <option value="return_to_vault">
                          Devolver artefatos ao Cofre da campanha
                        </option>
                        <option value="keep_archived">
                          Manter registro arquivado na ficha anterior
                        </option>
                      </select>
                    </label>
                  )}

                  <label className="flex items-start gap-2 text-xs text-[#d6c3a9]">
                    <input
                      type="checkbox"
                      checked={preservePrevious}
                      onChange={(e) => setPreservePrevious(e.target.checked)}
                      className="mt-0.5 accent-[#c45c26]"
                    />
                    <span>
                      Preservar cópia arquivada recuperável no elenco da campanha (recomendado)
                    </span>
                  </label>

                  <label className="flex flex-col gap-1 text-xs text-[#b9a48a]">
                    Motivo / observação de auditoria (opcional)
                    <input
                      maxLength={240}
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder="Ex.: Aguardando confirmação da nova ficha do jogador"
                      className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-xs text-[#f3e6d0]"
                    />
                  </label>

                  <label className="flex items-start gap-2 text-xs text-[#f3e6d0]">
                    <input
                      type="checkbox"
                      checked={confirmed}
                      onChange={(e) => setConfirmed(e.target.checked)}
                      className="mt-0.5 accent-[#c45c26]"
                    />
                    <span>
                      Confirmo desvincular <strong>{selectedMember.hero.name}</strong> do elenco
                      ativo desta campanha sem excluir dados globais nem histórico.
                    </span>
                  </label>
                </div>
              ) : (
                <p className="text-xs text-amber-200">
                  Nenhum herói ativo selecionado para desvinculação.
                </p>
              )
            ) : (
              <>
                {playerMembers.length === 0 ? (
                  <p className="rounded-xl border border-amber-700/50 bg-amber-950/30 p-3 text-xs text-amber-200">
                    Não há membros ativos com papel de jogador nesta campanha ainda.
                  </p>
                ) : eligibleRoster.length === 0 ? (
                  <p className="rounded-xl border border-amber-700/50 bg-amber-950/30 p-3 text-xs text-amber-200">
                    Não há fichas pré-cadastradas disponíveis (não vinculadas) no elenco.
                  </p>
                ) : (
                  <div className="space-y-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="flex flex-col gap-1 text-xs text-[#b9a48a]">
                        Membro ativo da campanha
                        <select
                          aria-label="Membro ativo da campanha"
                          value={targetUserId}
                          onChange={(e) => {
                            setTargetUserId(e.target.value);
                            setConfirmed(false);
                            setArtifactsPolicy("block");
                            setError(null);
                          }}
                          className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-2 text-xs text-[#f3e6d0]"
                        >
                          {playerMembers.map((m) => (
                            <option key={m.userId} value={m.userId}>
                              {m.alias} ·{" "}
                              {m.hero ? `Atual: ${m.hero.name}` : "Sem ficha vinculada"}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="flex flex-col gap-1 text-xs text-[#b9a48a]">
                        Ficha pré-cadastrada elegível
                        <select
                          aria-label="Ficha pré-cadastrada elegível"
                          value={rosterId}
                          onChange={(e) => {
                            setRosterId(e.target.value);
                            setConfirmed(false);
                            setArtifactsPolicy("block");
                            setError(null);
                          }}
                          className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-2 text-xs text-[#f3e6d0]"
                        >
                          {eligibleRoster.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.name} · Nv {r.level}
                              {r.playerLabel ? ` (${r.playerLabel})` : ""}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    {loadingPreview && (
                      <p className="text-xs text-[#8f7b65]">
                        Validando elegibilidade, revisão e bloqueios da campanha...
                      </p>
                    )}

                    {preview && (
                      <div className="space-y-3">
                        {preview.blockers.length > 0 && (
                          <div className="space-y-2 rounded-xl border border-red-700/60 bg-red-950/40 p-3 text-xs text-red-200">
                            <p className="font-semibold">Bloqueios encontrados:</p>
                            <ul className="list-disc space-y-0.5 pl-4">
                              {preview.blockers.map((b) => (
                                <li key={b.code}>{b.message}</li>
                              ))}
                            </ul>
                            {(preview.orphanedClosedSessionRunsCount ?? 0) > 0 && (
                              <div className="mt-2 space-y-1.5 rounded-lg border border-amber-600/60 bg-amber-950/50 p-2.5 text-amber-100">
                                <p className="text-[11px]">
                                  Encontrado(s) {preview.orphanedClosedSessionRunsCount} encontro(s)
                                  órfão(s) ligado(s) exclusivamente a sessão já encerrada. Você pode
                                  finalizá-lo(s) com auditoria (desfecho <code>custom</code>, sem
                                  recompensa e preservando histórico).
                                </p>
                                <button
                                  type="button"
                                  disabled={repairBusy || busy}
                                  onClick={() => void handleRepairOrphanedRuns()}
                                  className="rounded-lg border border-amber-400/70 bg-amber-900/60 px-3 py-1.5 text-xs font-semibold text-amber-50 hover:bg-amber-900/90 disabled:opacity-50"
                                >
                                  {repairBusy
                                    ? "Reparando..."
                                    : "Reparar encontro órfão de sessão encerrada"}
                                </button>
                              </div>
                            )}
                          </div>
                        )}

                        {repairFeedback && (
                          <div className="rounded-xl border border-emerald-700/60 bg-emerald-950/40 p-3 text-xs text-emerald-200">
                            {repairFeedback}
                          </div>
                        )}

                        {exceptionFeedback && (
                          <div className="rounded-xl border border-emerald-700/60 bg-emerald-950/40 p-3 text-xs text-emerald-200">
                            {exceptionFeedback}
                          </div>
                        )}

                        {(preview.targetRoster.prestigeAlignmentConflicts?.length ?? 0) > 0 && (
                          <div
                            data-testid="gm-alignment-exception-panel"
                            className="space-y-2.5 rounded-xl border border-amber-600/70 bg-amber-950/35 p-3 text-xs text-amber-100"
                          >
                            <div className="space-y-1">
                              <p className="font-semibold text-[#f0c36a]">
                                Exceção individual de tendência (exclusiva do Mestre)
                              </p>
                              <p className="text-[11px] text-amber-100/90">
                                Esta ficha bloqueia requisito de tendência de classe de prestígio.
                                Como Mestre, você pode autorizar uma exceção auditável e revogável
                                vinculada <strong>somente</strong> a esta campanha, ao jogador{" "}
                                <strong>{preview.member.alias}</strong>, à ficha{" "}
                                <strong>{preview.targetRoster.name}</strong> (rev{" "}
                                {preview.targetRoster.revision}) e à tendência concreta abaixo — sem
                                alterar regras globais, Arena ou demais requisitos.
                              </p>
                              {(preview.targetRoster.nonAlignmentErrors?.length ?? 0) > 0 && (
                                <p className="text-[11px] font-medium text-red-200">
                                  Atenção: existem outros erros de validação nesta ficha que
                                  continuarão bloqueando o vínculo mesmo após autorizar a tendência.
                                </p>
                              )}
                            </div>

                            <label className="flex flex-col gap-1 text-[11px] text-amber-200">
                              Motivo da exceção (obrigatório, mín. 5 caracteres)
                              <input
                                aria-label="Motivo da exceção individual de tendência"
                                maxLength={300}
                                value={exceptionReason}
                                onChange={(e) => setExceptionReason(e.target.value)}
                                placeholder="Ex.: Exceção individual aprovada pelo Mestre para este herói nesta campanha"
                                className="rounded-lg border border-amber-700/60 bg-[#140f0c] px-3 py-2 text-xs text-[#f3e6d0]"
                              />
                            </label>

                            <div className="flex flex-wrap gap-2">
                              {preview.targetRoster.prestigeAlignmentConflicts!.map((conflict) => (
                                <button
                                  key={`${conflict.prestigeClassId}:${conflict.actualAlignment}`}
                                  type="button"
                                  disabled={
                                    exceptionBusy || busy || exceptionReason.trim().length < 5
                                  }
                                  onClick={() => void handleGrantAlignmentException(conflict)}
                                  className="rounded-lg border border-amber-400/80 bg-amber-900/65 px-3 py-1.5 text-xs font-semibold text-amber-50 hover:bg-amber-800/80 disabled:opacity-45"
                                >
                                  {exceptionBusy
                                    ? "Autorizando..."
                                    : `Permitir exceção: ${conflict.prestigeClassName} (${ALIGNMENT_LABEL[conflict.actualAlignment]} / ${conflict.actualAlignment})`}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {(preview.targetRoster.appliedAlignmentExceptions?.length ?? 0) > 0 && (
                          <div
                            data-testid="gm-alignment-exception-active"
                            className="space-y-2 rounded-xl border border-amber-500/60 bg-[#231910] p-3 text-xs text-amber-100"
                          >
                            <p className="font-semibold text-[#f0c36a]">
                              Exceção individual do Mestre ativa para este vínculo
                            </p>
                            <ul className="space-y-1.5">
                              {preview.targetRoster.appliedAlignmentExceptions!.map((ex) => (
                                <li
                                  key={ex.id}
                                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-700/40 bg-[#16100c] px-2.5 py-2 text-[11px]"
                                >
                                  <div className="space-y-0.5">
                                    <p className="font-semibold text-[#f3e6d0]">
                                      {ex.prestigeClassName} · tendência {ex.allowedAlignment} (
                                      {ALIGNMENT_LABEL[ex.allowedAlignment]})
                                    </p>
                                    <p className="text-[#c9b498]">Motivo: {ex.reason}</p>
                                    <p className="text-[10px] text-[#8f7b65]">
                                      Concedida em{" "}
                                      {new Date(ex.grantedAt).toLocaleString("pt-BR")} · rev{" "}
                                      {ex.rosterRevision ?? preview.targetRoster.revision}
                                    </p>
                                  </div>
                                  <button
                                    type="button"
                                    disabled={exceptionBusy || busy}
                                    onClick={() =>
                                      void handleRevokeAlignmentException(
                                        ex.id,
                                        `${ex.prestigeClassName} (${ex.allowedAlignment})`,
                                      )
                                    }
                                    className="rounded border border-red-700/60 px-2.5 py-1 text-[11px] text-red-200 hover:bg-red-950/50 disabled:opacity-50"
                                  >
                                    Revogar exceção
                                  </button>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}

                        <div className="grid gap-2.5 sm:grid-cols-2">
                          <div className="space-y-1 rounded-xl border border-emerald-800/50 bg-[#16100c] p-3">
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
                              Nova ficha (destino)
                            </p>
                            <p className="text-sm font-semibold text-[#f3e6d0]">
                              {preview.targetRoster.name}
                            </p>
                            <p className="text-[11px] text-[#d6c3a9]">
                              {safeRaceName(preview.targetRoster.raceId)} ·{" "}
                              {preview.targetRoster.classSummary}
                            </p>
                            <p className="text-[11px] tabular-nums text-[#b9a48a]">
                              PV {preview.targetRoster.currentHp}/{preview.targetRoster.maxHp} · XP{" "}
                              {preview.targetRoster.xp.toLocaleString("pt-BR")}
                              {preview.targetRoster.goldCp > 0
                                ? ` · ${formatCp(preview.targetRoster.goldCp)}`
                                : ""}
                            </p>
                            <p className="text-[10px] text-[#8f7b65]">
                              {preview.targetRoster.originLabel} · rev{" "}
                              {preview.targetRoster.revision}
                            </p>
                            {preview.targetRoster.rosterArtifacts.length > 0 && (
                              <p className="text-[11px] text-[#f0c36a]">
                                Migra artefato(s) do pré-cadastro:{" "}
                                {preview.targetRoster.rosterArtifacts.map((a) => a.name).join(", ")}
                              </p>
                            )}
                          </div>

                          <div className="space-y-1 rounded-xl border border-[#3a2a1c] bg-[#16100c] p-3">
                            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#d4a054]">
                              Ficha atual de {preview.member.alias}
                            </p>
                            {preview.currentHero ? (
                              <>
                                <p className="text-sm font-semibold text-[#f3e6d0]">
                                  {preview.currentHero.name}
                                </p>
                                <p className="text-[11px] text-[#d6c3a9]">
                                  {preview.currentHero.classSummary}
                                </p>
                                <p className="text-[11px] tabular-nums text-[#b9a48a]">
                                  PV {preview.currentHero.currentHp}/{preview.currentHero.maxHp} ·
                                  XP {preview.currentHero.xp.toLocaleString("pt-BR")}
                                </p>
                                {preview.currentHero.heldArtifacts.length > 0 && (
                                  <p className="text-[11px] text-amber-300">
                                    Porta artefato(s):{" "}
                                    {preview.currentHero.heldArtifacts
                                      .map((a) => a.name)
                                      .join(", ")}
                                  </p>
                                )}
                              </>
                            ) : (
                              <p className="text-[11px] text-[#b9a48a]">
                                Sem ficha ativa no momento (estado transitório válido).
                              </p>
                            )}
                          </div>
                        </div>

                        {preview.requiresArtifactDecision && preview.currentHero && (
                          <label className="flex flex-col gap-1 rounded-xl border border-amber-700/60 bg-amber-950/30 p-3 text-xs text-amber-200">
                            <span className="font-semibold">
                              Decisão obrigatória: artefatos de {preview.currentHero.name}
                            </span>
                            <select
                              value={artifactsPolicy}
                              onChange={(e) =>
                                setArtifactsPolicy(
                                  e.target.value as GmHeroBindingArtifactsPolicy,
                                )
                              }
                              className="rounded-lg border border-amber-700/60 bg-[#140f0c] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
                            >
                              <option value="block">Selecione como tratar os artefatos...</option>
                              <option value="return_to_vault">
                                Devolver artefatos do herói anterior ao Cofre da campanha
                              </option>
                              <option value="keep_archived">
                                Manter no registro arquivado (sem migrar para a nova ficha)
                              </option>
                            </select>
                          </label>
                        )}

                        {preview.currentHero && (
                          <label className="flex items-start gap-2 text-xs text-[#d6c3a9]">
                            <input
                              type="checkbox"
                              checked={preservePrevious}
                              onChange={(e) => setPreservePrevious(e.target.checked)}
                              className="mt-0.5 accent-[#c45c26]"
                            />
                            <span>
                              Preservar {preview.currentHero.name} como pré-cadastro arquivado e
                              recuperável (sem alterar a ficha global nem outras campanhas)
                            </span>
                          </label>
                        )}

                        {mode === "invite" && (
                          <label className="flex flex-col gap-1 text-xs text-[#b9a48a]">
                            Validade do link de vinculação
                            <select
                              value={expiresInHours}
                              onChange={(e) => setExpiresInHours(Number(e.target.value) || 72)}
                              className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-2 text-xs text-[#f3e6d0]"
                            >
                              <option value={24}>24 horas</option>
                              <option value={72}>72 horas (recomendado)</option>
                              <option value={168}>7 dias</option>
                            </select>
                          </label>
                        )}

                        {mode === "bind" && (
                          <label className="flex flex-col gap-1 text-xs text-[#b9a48a]">
                            Observação de auditoria (opcional)
                            <input
                              maxLength={240}
                              value={reason}
                              onChange={(e) => setReason(e.target.value)}
                              placeholder="Ex.: Ficha confirmada com o jogador antes da sessão"
                              className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-xs text-[#f3e6d0]"
                            />
                          </label>
                        )}

                        <div className="rounded-xl border border-[#3a2a1c] bg-[#16100c] p-3 text-[11px] text-[#b9a48a]">
                          <p className="font-semibold text-[#f0c36a]">Efeitos e isolamento:</p>
                          <ul className="mt-1 list-disc space-y-0.5 pl-4">
                            {preview.guarantees.map((g) => (
                              <li key={g}>{g}</li>
                            ))}
                          </ul>
                        </div>

                        <label className="flex items-start gap-2 text-xs text-[#f3e6d0]">
                          <input
                            type="checkbox"
                            checked={confirmed}
                            disabled={!preview.canProceed || artifactDecisionPending}
                            onChange={(e) => setConfirmed(e.target.checked)}
                            className="mt-0.5 accent-[#c45c26]"
                          />
                          <span>
                            {mode === "invite"
                              ? `Confirmo gerar convite pessoal de uso único para ${preview.member.alias} vincular ${preview.targetRoster.name}.`
                              : `Confirmo vincular ${preview.targetRoster.name} ao membro ${preview.member.alias}${preview.currentHero ? `, arquivando ${preview.currentHero.name} no elenco desta campanha` : ""}.`}
                          </span>
                        </label>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}

            <div className="flex flex-wrap justify-end gap-2 border-t border-[#3a2a1c] pt-3">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-[#3a2a1c] px-3.5 py-2 text-xs text-[#b9a48a] hover:text-[#f3e6d0]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={
                  busy ||
                  !confirmed ||
                  artifactDecisionPending ||
                  (mode !== "unlink" && (!preview || !preview.canProceed))
                }
                className="rounded-lg bg-[#c45c26] px-4 py-2 text-xs font-semibold text-white hover:bg-[#d9692f] disabled:opacity-50"
              >
                {busy
                  ? "Processando..."
                  : mode === "unlink"
                    ? "Confirmar desvinculação"
                    : mode === "invite"
                      ? "Gerar link de vinculação"
                      : "Confirmar vinculação"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
