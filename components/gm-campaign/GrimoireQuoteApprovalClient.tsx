"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { gmFetch } from "./client-api";

interface GrimoireOperationSummary {
  index: number;
  action: string;
  ok: boolean;
  labelPt: string;
  listId: string | null;
  slotCircle: number | null;
  slotKind: string | null;
  spellId: string;
  removedSpellId?: string;
  storageKey?: string;
  occurrenceIndex?: number;
  quantity?: number;
  metamagic?: {
    featId: string;
    slotAdjustment: number;
    projectedDurationPt: string;
  } | null;
  support: string;
  runtimeExecutable: boolean;
  costCp?: number;
  timeTextPt?: string | null;
}

interface GrimoireCircleDiffSummary {
  listId: string;
  labelPt: string;
  circle: number;
  normalBefore: string[];
  normalAfter: string[];
  normalCap: number;
  domainBefore: string | null;
  domainAfter: string | null;
  domainCap: number;
  knownBefore: string[];
  knownAfter: string[];
  knownCap: number;
  spellbookBefore: string[];
  spellbookAfter: string[];
}

interface SessionAnyspellPartyImpact {
  elapsedSeconds: number;
  elapsedMinutes: number;
  clockBeforeSeconds: number;
  clockAfterSeconds: number;
  activePartyHeroCount: number;
  otherHeroesCount: number;
  casterExpiringEffectLabels: string[];
  casterTransformationExpires: boolean;
  otherHeroesAffectedCount: number;
  otherHeroesExpiringEffectsTotal: number;
  otherHeroesExpiringTransformationsTotal: number;
}

interface SessionAnyspellContextView {
  sessionId: string;
  sessionTitle?: string;
  sessionRevision: number;
  clockBeforeSeconds: number;
  clockAfterSeconds: number;
  partyImpact?: SessionAnyspellPartyImpact;
}

type ResolveAction =
  | "approve"
  | "approve_and_execute"
  | "approve_gm_time"
  | "approve_gm_time_and_execute"
  | "approve_dual"
  | "approve_dual_and_execute"
  | "reject";

interface GrimoireQuoteDetailResponse {
  quoteId: string;
  clientId: string;
  clientName: string;
  contextType: "global" | "gm_hero";
  characterId: string;
  characterName: string;
  campaignId: string | null;
  campaignTitle: string | null;
  actorRole: "owner" | "gm";
  viewerRole?: "principal_owner" | "principal_gm_dual" | "campaign_gm_time_approver";
  requiresGmTimeApproval?: boolean;
  sessionId?: string | null;
  expectedSessionRevision?: number | null;
  expectedClockSeconds?: number | null;
  sessionContext?: SessionAnyspellContextView | null;
  sheetApproved?: boolean;
  gmTimeApproved?: boolean;
  gmTimeApprovedAt?: string | null;
  gmTimeApprovedByMe?: boolean;
  canApproveSheet?: boolean;
  canApproveGmTime?: boolean;
  canDualApprove?: boolean;
  canExecuteOnThisApproval?: boolean;
  expectedRevision: number;
  expectedGrimoireRevision: number;
  previewHash: string;
  stateFingerprint: string;
  status:
    | "pending_approval"
    | "approved"
    | "executed"
    | "rejected"
    | "expired"
    | "stale";
  liveStaleReason: string | null;
  activeState: {
    canModifyNow: boolean;
    hasActiveCombat: boolean;
    hasActiveSession: boolean;
    hasActiveLobby?: boolean;
    blockedReason?: string;
    nextEntryNotice: string;
  } | null;
  summary: {
    operations: GrimoireOperationSummary[];
    circleDiffs: GrimoireCircleDiffSummary[];
    anyspellDiffs?: Array<{
      entryId: string;
      domainSlotCircle: 3 | 6;
      arcaneSpellNamePt: string;
      arcaneCircle: number;
      arcaneListId: string;
      casterLevel: number;
      expectedDc: number;
      sourceLabel: string;
      arcaneSpellFailurePercent: number;
      runtimeExecutable: boolean;
      requiresGmTimeApproval?: boolean;
      clockBeforeSeconds?: number;
      clockAfterSeconds?: number;
      partyImpact?: SessionAnyspellPartyImpact;
    }>;
    consumedResources?: Array<{
      spellNamePt: string;
      sourceLabelPt: string;
      pagesRequired: number;
      usesBlessedBook: boolean;
      inkCostCp: number;
      studyHours: number;
      spellcraftDc: number;
      take10Total: number;
    }>;
    totalCostCp?: number;
    totalCostGp?: number;
    estimatedTimeNotes?: string[];
    grimoireRevisionBefore: number;
    grimoireRevisionAfter: number;
    ambiguities?: Array<{ code: string; messagePt: string }>;
    warnings: string[];
    isolationNote?: string;
    sessionAnyspellContext?: SessionAnyspellContextView;
  };
  approvedAt: string | null;
  rejectedAt: string | null;
  executedAt: string | null;
  executionReceipt: Record<string, unknown> | null;
  expiresAt: string;
  createdAt: string;
}

function formatClockMinutesPt(seconds: number | null | undefined): string {
  if (typeof seconds !== "number" || !Number.isFinite(seconds)) return "0 min";
  const mins = Math.round((seconds / 60) * 100) / 100;
  return `${mins.toLocaleString("pt-BR")} min`;
}

function formatCpPt(cp: number): string {
  const sign = cp < 0 ? "−" : "";
  const abs = Math.abs(cp);
  const gp = Math.floor(abs / 100);
  const sp = Math.floor((abs % 100) / 10);
  const c = abs % 10;
  const parts: string[] = [];
  if (gp > 0 || (sp === 0 && c === 0)) parts.push(`${gp.toLocaleString("pt-BR")} PO`);
  if (sp > 0) parts.push(`${sp} PP`);
  if (c > 0) parts.push(`${c} PC`);
  return `${sign}${parts.join(" ")}`;
}

function formatDateTime(iso: string | null): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("pt-BR", {
      dateStyle: "short",
      timeStyle: "short",
    });
  } catch {
    return iso;
  }
}

const SUPPORT_BADGE: Record<string, { label: string; className: string }> = {
  automated: {
    label: "Automatizada",
    className: "border-emerald-700/60 bg-emerald-950/60 text-emerald-200",
  },
  partial: {
    label: "Parcial",
    className: "border-amber-700/60 bg-amber-950/60 text-amber-200",
  },
  manual: {
    label: "Manual",
    className: "border-orange-700/60 bg-orange-950/60 text-orange-200",
  },
  reference: {
    label: "Referência",
    className: "border-zinc-600/70 bg-zinc-900 text-zinc-300",
  },
};

const ACTION_LABEL: Record<string, string> = {
  prepare: "Preparar",
  unprepare: "Remover",
  replace: "Substituir",
  learn: "Aprender",
  inscribe: "Inscrever",
  "prepare-anyspell": "Anyspell",
};

const STATUS_BANNER: Record<
  GrimoireQuoteDetailResponse["status"],
  { label: string; className: string }
> = {
  pending_approval: {
    label: "Aguardando sua confirmação",
    className: "border-[#d4a054]/60 bg-[#261a0f] text-[#f0c36a]",
  },
  approved: {
    label: "Aprovada — pronta para o assistente executar",
    className: "border-sky-700/60 bg-sky-950/50 text-sky-200",
  },
  executed: {
    label: "Executada com sucesso",
    className: "border-emerald-700/60 bg-emerald-950/50 text-emerald-200",
  },
  rejected: {
    label: "Recusada / cancelada",
    className: "border-red-700/60 bg-red-950/40 text-red-200",
  },
  expired: {
    label: "Expirada",
    className: "border-zinc-700 bg-zinc-900 text-zinc-300",
  },
  stale: {
    label: "Obsoleta (ficha, vitals ou política mudou)",
    className: "border-amber-700/60 bg-amber-950/50 text-amber-200",
  },
};

export function GrimoireQuoteApprovalClient({ quoteId }: { quoteId: string }) {
  const [quote, setQuote] = useState<GrimoireQuoteDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<ResolveAction | null>(null);
  const [confirmSheetApproval, setConfirmSheetApproval] = useState(false);
  const [confirmGmTimeApproval, setConfirmGmTimeApproval] = useState(false);

  async function reloadQuote() {
    try {
      const data = await gmFetch<GrimoireQuoteDetailResponse>(
        `/api/mesa/conexoes-ia/grimorio/${encodeURIComponent(quoteId)}`,
      );
      setQuote(data);
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Não foi possível carregar esta proposta.",
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    gmFetch<GrimoireQuoteDetailResponse>(
      `/api/mesa/conexoes-ia/grimorio/${encodeURIComponent(quoteId)}`,
    )
      .then((data) => {
        if (!active) return;
        setQuote(data);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : "Não foi possível carregar esta proposta de grimório.",
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [quoteId]);

  async function submitAction(action: ResolveAction) {
    if (busyAction) return;
    setBusyAction(action);
    setError(null);
    setNotice(null);
    try {
      const isDual = action === "approve_dual" || action === "approve_dual_and_execute";
      const res = await gmFetch<{
        ok: true;
        status: string;
        sheetApproved?: boolean;
        gmTimeApproved?: boolean;
        receipt?: Record<string, unknown>;
      }>(`/api/mesa/conexoes-ia/grimorio/${encodeURIComponent(quoteId)}`, {
        method: "POST",
        json: isDual
          ? {
              action,
              confirmSheetApproval,
              confirmGmTimeApproval,
            }
          : { action },
      });
      if (res.status === "executed") {
        setNotice(
          quote?.requiresGmTimeApproval
            ? "Ritual Anyspell na Mesa aplicado atomicamente (+15 min / +900s no relógio compartilhado do grupo)!"
            : "Seleção de grimório aprovada e aplicada atomicamente no servidor! Você já pode voltar ao assistente ou à ficha.",
        );
      } else if (res.status === "approved") {
        setNotice(
          quote?.requiresGmTimeApproval
            ? "Dupla aprovação concluída (ficha + relógio do Mestre)! O assistente MCP já pode concluir execute_character_grimoire_changes."
            : "Seleção aprovada! Agora informe ao assistente MCP para concluir execute_character_grimoire_changes.",
        );
      } else if (res.status === "pending_approval") {
        if (action === "approve_gm_time") {
          setNotice(
            "Autorização de +15 min (+900s) do Mestre registrada! Ainda falta a aprovação humana da ficha pelo jogador.",
          );
        } else {
          setNotice(
            "Alteração na ficha aprovada! Agora aguarde o Mestre ativo da campanha autorizar o avanço de +15 min (+900s) no relógio compartilhado da Mesa.",
          );
        }
      } else {
        setNotice("Proposta recusada. Nenhuma alteração foi feita no grimório nem no relógio.");
      }
      await reloadQuote();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Falha ao processar sua confirmação.",
      );
    } finally {
      setBusyAction(null);
    }
  }

  if (loading) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-12 text-sm text-[#b9a48a]">
        Carregando proposta de grimório MCP...
      </main>
    );
  }

  if (!quote) {
    return (
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-12">
        <div className="rounded-xl border border-red-700/60 bg-red-950/40 px-4 py-3 text-sm text-red-200">
          {error ?? "Proposta de grimório não encontrada."}
        </div>
        <Link
          href="/mesa/conexoes-ia"
          className="inline-block text-xs uppercase tracking-[0.2em] text-[#d4a054] underline"
        >
          ← Voltar para Conexões de IA
        </Link>
      </main>
    );
  }

  const s = quote.summary;
  const isMesaAnyspell = Boolean(quote.requiresGmTimeApproval);
  const sessionCtx = quote.sessionContext ?? s.sessionAnyspellContext ?? null;
  const partyImpact = sessionCtx?.partyImpact ?? s.anyspellDiffs?.[0]?.partyImpact ?? null;
  const sheetApproved = Boolean(quote.sheetApproved ?? quote.approvedAt);
  const gmTimeApproved = Boolean(quote.gmTimeApproved ?? !isMesaAnyspell);
  const viewerRole = quote.viewerRole ?? "principal_owner";

  const statusInfo =
    isMesaAnyspell && quote.status === "pending_approval"
      ? {
          label:
            sheetApproved && !gmTimeApproved
              ? "Ficha aprovada — aguardando Mestre (+15 min)"
              : !sheetApproved && gmTimeApproved
                ? "Mestre autorizou +15 min — aguardando dono da ficha"
                : "Aguardando dupla aprovação (Ficha + Mestre)",
          className: "border-[#d4a054]/60 bg-[#261a0f] text-[#f0c36a]",
        }
      : STATUS_BANNER[quote.status];

  const canConfirmStandard =
    !isMesaAnyspell &&
    (quote.status === "pending_approval" || quote.status === "approved") &&
    !quote.liveStaleReason &&
    quote.activeState?.canModifyNow !== false;
  const canReject =
    quote.status === "pending_approval" || quote.status === "approved";
  const dualCheckboxesReady = confirmSheetApproval && confirmGmTimeApproval;

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-5 px-4 py-6 sm:px-6 sm:py-10">
      <div className="space-y-2">
        <Link
          href="/mesa/conexoes-ia"
          className="text-xs uppercase tracking-[0.2em] text-[#b9a48a] hover:text-[#d4a054]"
        >
          ← Conexões de IA (MCP)
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-xl font-semibold text-[#f3e6d0] sm:text-2xl">
            {isMesaAnyspell
              ? "Confirmar Ritual Anyspell na Mesa (+15 min)"
              : "Confirmar Alterações de Grimório"}
          </h1>
          <span
            className={`rounded-full border px-3 py-1 text-xs font-medium ${statusInfo.className}`}
          >
            {statusInfo.label}
          </span>
        </div>
        <p className="text-xs text-[#b9a48a] sm:text-sm">
          {isMesaAnyspell
            ? "Este ritual prepara uma magia arcana no espaço de domínio Anyspell na sessão ativa da Mesa e avança o relógio compartilhado do grupo em +15 minutos (+900s). Exige aprovação humana da ficha e autorização explícita do Mestre ativo."
            : "Revise a lista exata de magias, círculos, espaços, custos/tempo e suporte. Uma única confirmação autoriza o lote inteiro de forma atômica (tudo ou nada, sem descanso e sem edição parcial)."}
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-red-700/60 bg-red-950/40 px-4 py-3 text-sm text-red-200">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-700/60 bg-emerald-950/40 px-4 py-3 text-sm text-emerald-200">
          {notice}
        </div>
      )}
      {quote.liveStaleReason && (
        <div className="rounded-xl border border-amber-700/60 bg-amber-950/40 px-4 py-3 text-sm text-amber-200">
          <strong>Proposta desatualizada:</strong> {quote.liveStaleReason} Solicite ao assistente
          uma nova prévia.
        </div>
      )}
      {!isMesaAnyspell && quote.activeState && !quote.activeState.canModifyNow && (
        <div className="rounded-xl border border-amber-700/60 bg-amber-950/40 px-4 py-3 text-sm text-amber-200">
          <strong>Checkpoint seguro necessário:</strong> {quote.activeState.blockedReason}
        </div>
      )}
      {quote.status === "executed" && quote.executionReceipt && (
        <section className="rounded-2xl border border-emerald-700/60 bg-emerald-950/30 p-4 text-xs text-emerald-100 space-y-1.5">
          <p className="font-semibold text-emerald-200">
            Recibo de aplicação atômica
          </p>
          {quote.executionReceipt.executionMode === "mesa_anyspell" ? (
            <>
              <p className="font-mono text-[11px] text-emerald-100/90">
                Sessão rev:{" "}
                {String(
                  quote.executionReceipt.previousSessionRevision ??
                    quote.expectedSessionRevision ??
                    "?",
                )}{" "}
                → {String(quote.executionReceipt.newSessionRevision ?? "?")}
                {" · "}
                Relógio:{" "}
                {formatClockMinutesPt(
                  Number(quote.executionReceipt.previousClockSeconds ?? 0),
                )}{" "}
                →{" "}
                {formatClockMinutesPt(
                  Number(quote.executionReceipt.nextClockSeconds ?? 900),
                )}{" "}
                (+15 min / +900s)
              </p>
              <p className="text-[11px] text-emerald-100/90">
                Heróis atualizados na passagem de tempo:{" "}
                {String(quote.executionReceipt.affectedHeroCount ?? 1)} · Build permanente
                preservado na revisão {String(quote.executionReceipt.previousRevision ?? quote.expectedRevision)}.
              </p>
            </>
          ) : (
            <p className="font-mono text-[11px] text-emerald-100/90">
              Revisão da ficha: {String(quote.executionReceipt.previousRevision ?? quote.expectedRevision)}{" "}
              → {String(quote.executionReceipt.newRevision ?? "?")}
              {" · "}
              Grimório: {String(quote.executionReceipt.grimoireRevisionBefore ?? quote.expectedGrimoireRevision)}{" "}
              → {String(quote.executionReceipt.grimoireRevisionAfter ?? "?")}
            </p>
          )}
          <p className="text-[11px] text-emerald-200/80">
            Aplicado em {formatDateTime(quote.executedAt)}
          </p>
        </section>
      )}

      {/* Bloco dedicado A2: Dupla aprovação + impacto compartilhado de +15 min na Mesa */}
      {isMesaAnyspell && (
        <section className="rounded-2xl border border-amber-700/60 bg-[#23180f] p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-[#f0c36a]">
              Relógio Compartilhado da Mesa (+15 min / +900s) &amp; Dupla Aprovação
            </h2>
            {sessionCtx && (
              <span className="rounded-full border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-0.5 font-mono text-[11px] text-[#cbb89e]">
                Sessão rev {sessionCtx.sessionRevision}
              </span>
            )}
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3 text-xs space-y-1">
              <p className="text-[10px] uppercase tracking-wider text-[#b9a48a]">
                1. Aprovação da ficha ({quote.characterName})
              </p>
              <p className={sheetApproved ? "font-semibold text-emerald-300" : "font-semibold text-amber-200"}>
                {sheetApproved
                  ? `Aprovada em ${formatDateTime(quote.approvedAt)}`
                  : "Pendente de confirmação"}
              </p>
            </div>
            <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3 text-xs space-y-1">
              <p className="text-[10px] uppercase tracking-wider text-[#b9a48a]">
                2. Autorização do Mestre (+15 min no relógio)
              </p>
              <p className={gmTimeApproved ? "font-semibold text-emerald-300" : "font-semibold text-amber-200"}>
                {gmTimeApproved
                  ? `Autorizada em ${formatDateTime(quote.gmTimeApprovedAt ?? null)}`
                  : "Pendente de autorização do Mestre ativo"}
              </p>
            </div>
          </div>

          {sessionCtx && (
            <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3 text-xs space-y-1.5">
              <p className="font-semibold text-[#f3e6d0]">
                Sessão: {sessionCtx.sessionTitle ?? sessionCtx.sessionId}
              </p>
              <p className="text-[#cbb89e]">
                Relógio de exploração:{" "}
                <strong className="text-[#f0c36a]">
                  {formatClockMinutesPt(sessionCtx.clockBeforeSeconds)} →{" "}
                  {formatClockMinutesPt(sessionCtx.clockAfterSeconds)} (+15 min / +900s)
                </strong>
              </p>
              {partyImpact && (
                <div className="space-y-1 pt-1 text-[11px] text-[#b9a48a]">
                  <p>
                    <strong className="text-[#f3e6d0]">Conjurador ({quote.characterName}):</strong>{" "}
                    {partyImpact.casterExpiringEffectLabels.length > 0
                      ? `efeito(s) que expiram nestes 15 min: ${partyImpact.casterExpiringEffectLabels.join(", ")}`
                      : "nenhum efeito ativo expira nestes 15 min."}
                    {partyImpact.casterTransformationExpires
                      ? " Transformação ativa expira neste intervalo."
                      : ""}
                  </p>
                  <p>
                    <strong className="text-[#f3e6d0]">Demais heróis ativos ({partyImpact.otherHeroesCount}):</strong>{" "}
                    {partyImpact.otherHeroesExpiringEffectsTotal > 0 ||
                    partyImpact.otherHeroesExpiringTransformationsTotal > 0
                      ? `${partyImpact.otherHeroesExpiringEffectsTotal} efeito(s) e ${partyImpact.otherHeroesExpiringTransformationsTotal} transformação(ões) expiram no grupo (contagem agregada, sem expor detalhes privados de terceiros).`
                      : "nenhum efeito ou transformação de outros heróis expira nestes 15 min (contagem agregada)."}
                  </p>
                </div>
              )}
              <p className="pt-1 text-[11px] text-[#8f7c66]">
                Garantia: a fonte escrita não é consumida, a magia arcana não é aprendida permanentemente,
                nenhum espaço gasto é recuperado e nenhum descanso é concedido.
              </p>
            </div>
          )}
        </section>
      )}

      {/* Identificação do alvo e contexto */}
      <section className="rounded-2xl border border-[#3a2a1c] bg-[#1a130e] p-4 sm:p-5 space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider ${
              quote.contextType === "global"
                ? "border-sky-700/60 bg-sky-950/60 text-sky-200"
                : "border-purple-700/60 bg-purple-950/60 text-purple-200"
            }`}
          >
            {quote.contextType === "global"
              ? "Ficha Global (Arena / História)"
              : `Campanha · ${quote.campaignTitle ?? quote.campaignId}`}
          </span>
          <span className="rounded-full border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-0.5 text-[11px] text-[#cbb89e]">
            {viewerRole === "campaign_gm_time_approver"
              ? "Solicitação do jogador · Revisão do Mestre (+15 min)"
              : quote.actorRole === "owner"
                ? "Sua própria ficha"
                : "Ação como Mestre autorizado"}
          </span>
        </div>

        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold text-[#f3e6d0]">{quote.characterName}</h2>
          <span className="font-mono text-[11px] text-[#8f7c66]">
            rev {quote.expectedRevision} (grimório {quote.expectedGrimoireRevision}) · expira{" "}
            {formatDateTime(quote.expiresAt)}
          </span>
        </div>

        <p className="text-xs text-[#b9a48a]">
          Solicitado por <strong className="text-[#f3e6d0]">{quote.clientName}</strong> · ID:{" "}
          <code className="text-[#cbb89e]">{quote.characterId}</code>
        </p>
        {s.isolationNote && <p className="text-[11px] text-[#8f7c66]">{s.isolationNote}</p>}
      </section>

      {/* Custo / Tempo quando aplicável (inscrição ou Anyspell) */}
      {((s.totalCostCp ?? 0) > 0 || (s.estimatedTimeNotes?.length ?? 0) > 0) && (
        <section className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border border-[#3a2a1c] bg-[#1a130e] p-4">
            <p className="text-[11px] uppercase tracking-wider text-[#b9a48a]">
              Custo em materiais / tinta
            </p>
            <p className="mt-1 text-lg font-semibold text-[#f3e6d0]">
              {formatCpPt(s.totalCostCp ?? 0)}
            </p>
          </div>
          <div className="rounded-2xl border border-[#3a2a1c] bg-[#1a130e] p-4">
            <p className="text-[11px] uppercase tracking-wider text-[#b9a48a]">
              Tempo estimado em jogo
            </p>
            <p className="mt-1 text-xs text-[#f3e6d0]">
              {(s.estimatedTimeNotes ?? []).join(" · ") || "Sem gasto de relógio"}
            </p>
          </div>
        </section>
      )}

      {/* Operações ordenadas */}
      <section className="rounded-2xl border border-[#3a2a1c] bg-[#1a130e] p-4 sm:p-5 space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-[#f0c36a]">
          Operações propostas ({s.operations.length})
        </h2>
        <div className="divide-y divide-[#3a2a1c] rounded-xl border border-[#3a2a1c] bg-[#140f0c]">
          {s.operations.map((op) => {
            const badge = SUPPORT_BADGE[op.support] ?? SUPPORT_BADGE.reference;
            return (
              <div
                key={`${op.index}-${op.action}-${op.spellId}`}
                className="flex flex-col gap-1.5 px-3.5 py-3 text-xs sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded bg-[#241a12] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[#f0c36a]">
                      {ACTION_LABEL[op.action] ?? op.action}
                    </span>
                    <span className="font-medium text-[#f3e6d0]">{op.labelPt}</span>
                    {badge && (
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                    )}
                    {!op.runtimeExecutable && (
                      <span className="rounded-full border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[10px] text-zinc-400">
                        Sem motor de combate
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2 text-[11px] text-[#b9a48a]">
                    {op.listId && <span>Lista: {op.listId}</span>}
                    {op.slotCircle !== null && <span>· {op.slotCircle}º círculo</span>}
                    {op.slotKind && <span>· {op.slotKind}</span>}
                    {op.metamagic && (
                      <span className="text-amber-200">
                        · Metamagia: {op.metamagic.featId} (+{op.metamagic.slotAdjustment}, duração{" "}
                        {op.metamagic.projectedDurationPt})
                      </span>
                    )}
                    {op.timeTextPt && <span>· Tempo: {op.timeTextPt}</span>}
                  </div>
                </div>
                {(op.costCp ?? 0) > 0 && (
                  <div className="shrink-0 font-mono text-xs font-semibold text-amber-200">
                    −{formatCpPt(op.costCp!)}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Diff Antes -> Depois por lista e círculo */}
      {s.circleDiffs.length > 0 && (
        <section className="rounded-2xl border border-[#3a2a1c] bg-[#1a130e] p-4 sm:p-5 space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-[#f0c36a]">
            Mudanças por lista e círculo (Antes → Depois)
          </h2>
          <div className="space-y-2.5">
            {s.circleDiffs.map((diff) => (
              <div
                key={`${diff.listId}-${diff.circle}`}
                className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3.5 text-xs space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong className="text-[#f3e6d0]">
                    {diff.labelPt} · {diff.circle}º círculo
                  </strong>
                  <span className="font-mono text-[11px] text-[#b9a48a]">
                    Normais: {diff.normalBefore.length} → {diff.normalAfter.length}/{diff.normalCap}
                    {diff.domainCap > 0
                      ? ` · Domínio: ${diff.domainBefore ? 1 : 0} → ${diff.domainAfter ? 1 : 0}/${diff.domainCap}`
                      : ""}
                  </span>
                </div>

                {(diff.normalBefore.length > 0 || diff.normalAfter.length > 0) && (
                  <div className="grid gap-1.5 sm:grid-cols-2">
                    <div className="rounded-lg border border-[#2d2117] bg-[#1a130e] p-2">
                      <span className="block text-[10px] uppercase text-[#8f7c66]">
                        Normais antes
                      </span>
                      <span className="break-words text-[#cbb89e]">
                        {diff.normalBefore.length > 0 ? diff.normalBefore.join(", ") : "—"}
                      </span>
                    </div>
                    <div className="rounded-lg border border-emerald-900/50 bg-emerald-950/20 p-2">
                      <span className="block text-[10px] uppercase text-emerald-300">
                        Normais depois
                      </span>
                      <span className="break-words text-[#f3e6d0]">
                        {diff.normalAfter.length > 0 ? diff.normalAfter.join(", ") : "—"}
                      </span>
                    </div>
                  </div>
                )}

                {(diff.domainBefore !== diff.domainAfter) && (
                  <p className="text-[#cbb89e]">
                    Espaço de domínio:{" "}
                    <code className="text-[#b9a48a]">{diff.domainBefore ?? "vazio"}</code> →{" "}
                    <code className="text-emerald-200">{diff.domainAfter ?? "vazio"}</code>
                  </p>
                )}

                {JSON.stringify(diff.knownBefore) !== JSON.stringify(diff.knownAfter) && (
                  <p className="text-[#cbb89e]">
                    Conhecidas ({diff.knownAfter.length}/{diff.knownCap}):{" "}
                    <code className="text-[#b9a48a]">
                      {diff.knownBefore.join(", ") || "nenhuma"}
                    </code>{" "}
                    → <code className="text-emerald-200">{diff.knownAfter.join(", ")}</code>
                  </p>
                )}

                {JSON.stringify(diff.spellbookBefore) !== JSON.stringify(diff.spellbookAfter) && (
                  <p className="text-[#cbb89e]">
                    Grimório inscrito:{" "}
                    <code className="text-[#b9a48a]">
                      {diff.spellbookBefore.join(", ") || "vazio"}
                    </code>{" "}
                    → <code className="text-emerald-200">{diff.spellbookAfter.join(", ")}</code>
                  </p>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Preparos Anyspell */}
      {(s.anyspellDiffs?.length ?? 0) > 0 && (
        <section className="rounded-2xl border border-[#3a2a1c] bg-[#1a130e] p-4 sm:p-5 space-y-2.5">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-[#f0c36a]">
            Preparos Arcanos via Anyspell (15 min · fonte não consumida)
          </h2>
          <div className="space-y-2">
            {s.anyspellDiffs!.map((a) => (
              <div
                key={a.entryId}
                className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3 text-xs space-y-1"
              >
                <p className="font-semibold text-[#f3e6d0]">
                  Domínio {a.domainSlotCircle}º → {a.arcaneSpellNamePt} ({a.arcaneCircle}º{" "}
                  {a.arcaneListId})
                </p>
                <p className="text-[#b9a48a]">
                  NC {a.casterLevel} · CD {a.expectedDc} (SAB) · Fonte: {a.sourceLabel} (mantida no
                  inventário)
                  {a.arcaneSpellFailurePercent > 0
                    ? ` · ASF ${a.arcaneSpellFailurePercent}%`
                    : ""}
                  {a.runtimeExecutable ? " · Executável no motor" : " · Adjudicação manual"}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Materiais e pergaminhos consumidos na inscrição */}
      {(s.consumedResources?.length ?? 0) > 0 && (
        <section className="rounded-2xl border border-[#3a2a1c] bg-[#1a130e] p-4 sm:p-5 space-y-2.5">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-[#f0c36a]">
            Recursos consumidos na inscrição de grimório
          </h2>
          <div className="space-y-2">
            {s.consumedResources!.map((r, idx) => (
              <div
                key={`${r.spellNamePt}-${idx}`}
                className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3 text-xs space-y-1"
              >
                <p className="font-semibold text-[#f3e6d0]">
                  {r.spellNamePt} · {r.pagesRequired} página(s) · {r.studyHours}h
                </p>
                <p className="text-[#b9a48a]">
                  Pergaminho consumido: {r.sourceLabelPt} · Tinta:{" "}
                  {r.usesBlessedBook ? "0 PO (Grimório Abençoado)" : formatCpPt(r.inkCostCp)} ·
                  Identificar Mágica Tomar 10 = {r.take10Total} (CD {r.spellcraftDc})
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {s.warnings.length > 0 && (
        <section className="rounded-xl border border-amber-700/50 bg-amber-950/30 p-3.5 text-xs text-amber-100 space-y-1">
          <p className="font-semibold text-amber-200">Avisos e limitações:</p>
          {s.warnings.map((w, idx) => (
            <p key={idx}>• {w}</p>
          ))}
        </section>
      )}

      {/* Confirmação explícita dupla para Mestre autorizado da ficha (ambos checkboxes desmarcados por padrão) */}
      {isMesaAnyspell && quote.canDualApprove && (
        <section className="rounded-2xl border border-[#d4a054]/60 bg-[#1f160e] p-4 space-y-3 text-xs text-[#f3e6d0]">
          <p className="font-semibold text-[#f0c36a]">
            Confirmação dupla explícita (Mestre autorizado para a ficha)
          </p>
          <label className="flex items-start gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={confirmSheetApproval}
              onChange={(e) => setConfirmSheetApproval(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-[#c45c26]"
            />
            <span>
              <strong>1. Ficha do herói:</strong> confirmo preparar a magia arcana via Anyspell na
              ficha de <strong>{quote.characterName}</strong> conforme a autorização ativa.
            </span>
          </label>
          <label className="flex items-start gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={confirmGmTimeApproval}
              onChange={(e) => setConfirmGmTimeApproval(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-[#c45c26]"
            />
            <span>
              <strong>2. Relógio compartilhado da Mesa:</strong> como Mestre ativo, autorizo avançar
              o relógio de exploração da sessão em <strong>+15 minutos (+900s)</strong> e aplicar a
              passagem de tempo sobre todos os heróis ativos do grupo.
            </span>
          </label>
        </section>
      )}

      {/* Aviso de espera quando 1 de 2 aprovações já foi dada por este usuário */}
      {isMesaAnyspell &&
        quote.status === "pending_approval" &&
        !quote.liveStaleReason &&
        !quote.canApproveSheet &&
        !quote.canApproveGmTime &&
        !quote.canDualApprove && (
          <section className="rounded-xl border border-sky-700/60 bg-sky-950/30 p-3.5 text-xs text-sky-100">
            {viewerRole === "principal_owner" && sheetApproved && !gmTimeApproved
              ? "Sua aprovação da ficha já foi registrada. Aguarde o Mestre ativo da campanha abrir este link (ou /mesa/conexoes-ia) para autorizar o avanço de +15 min (+900s) no relógio da Mesa."
              : viewerRole === "campaign_gm_time_approver" && gmTimeApproved && !sheetApproved
                ? "Sua autorização de +15 min (+900s) como Mestre já foi registrada. Aguarde o jogador dono aprovar a alteração na ficha."
                : "Aguardando a conclusão da dupla aprovação."}
          </section>
        )}

      {/* Ações de confirmação */}
      <section className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end">
        {canReject && (
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void submitAction("reject")}
            className="w-full rounded-xl border border-red-700/60 bg-red-950/30 px-4 py-3 text-sm font-medium text-red-200 hover:bg-red-950/60 disabled:opacity-40 sm:w-auto"
          >
            {busyAction === "reject" ? "Recusando..." : "Recusar proposta"}
          </button>
        )}

        {/* Fluxo P1 padrão */}
        {canConfirmStandard && quote.status === "pending_approval" && (
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void submitAction("approve")}
            className="w-full rounded-xl border border-[#d4a054]/60 bg-[#241a10] px-4 py-3 text-sm font-medium text-[#f0c36a] hover:bg-[#332415] disabled:opacity-40 sm:w-auto"
          >
            {busyAction === "approve"
              ? "Aprovando..."
              : "Aprovar para o assistente executar"}
          </button>
        )}
        {canConfirmStandard && (
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void submitAction("approve_and_execute")}
            className="w-full rounded-xl bg-[#c45c26] px-5 py-3 text-sm font-semibold text-white shadow hover:bg-[#d9692f] disabled:opacity-40 sm:w-auto"
          >
            {busyAction === "approve_and_execute"
              ? "Aplicando grimório..."
              : "Aprovar e aplicar grimório agora"}
          </button>
        )}

        {/* Fluxo A2: Dono da ficha (não-GM) */}
        {isMesaAnyspell && quote.canApproveSheet && (
          <>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void submitAction("approve")}
              className="w-full rounded-xl border border-[#d4a054]/60 bg-[#241a10] px-4 py-3 text-sm font-medium text-[#f0c36a] hover:bg-[#332415] disabled:opacity-40 sm:w-auto"
            >
              {busyAction === "approve"
                ? "Aprovando ficha..."
                : gmTimeApproved
                  ? "Aprovar ficha (aguardar assistente)"
                  : "Aprovar ficha (aguardar Mestre +15 min)"}
            </button>
            {quote.canExecuteOnThisApproval && (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void submitAction("approve_and_execute")}
                className="w-full rounded-xl bg-[#c45c26] px-5 py-3 text-sm font-semibold text-white shadow hover:bg-[#d9692f] disabled:opacity-40 sm:w-auto"
              >
                {busyAction === "approve_and_execute"
                  ? "Aplicando Anyspell (+15 min)..."
                  : "Aprovar ficha e aplicar +15 min agora"}
              </button>
            )}
          </>
        )}

        {/* Fluxo A2: Mestre ativo aprovando +15 min em solicitação do jogador */}
        {isMesaAnyspell && quote.canApproveGmTime && (
          <>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void submitAction("approve_gm_time")}
              className="w-full rounded-xl border border-[#d4a054]/60 bg-[#241a10] px-4 py-3 text-sm font-medium text-[#f0c36a] hover:bg-[#332415] disabled:opacity-40 sm:w-auto"
            >
              {busyAction === "approve_gm_time"
                ? "Autorizando +15 min..."
                : sheetApproved
                  ? "Autorizar +15 min (aguardar assistente)"
                  : "Autorizar +15 min no relógio (aguardar jogador)"}
            </button>
            {quote.canExecuteOnThisApproval && (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void submitAction("approve_gm_time_and_execute")}
                className="w-full rounded-xl bg-[#c45c26] px-5 py-3 text-sm font-semibold text-white shadow hover:bg-[#d9692f] disabled:opacity-40 sm:w-auto"
              >
                {busyAction === "approve_gm_time_and_execute"
                  ? "Aplicando Anyspell (+15 min)..."
                  : "Autorizar +15 min e aplicar agora"}
              </button>
            )}
          </>
        )}

        {/* Fluxo A2: Mestre autorizado para a ficha com 2 checkboxes obrigatórios */}
        {isMesaAnyspell && quote.canDualApprove && (
          <>
            <button
              type="button"
              disabled={busyAction !== null || !dualCheckboxesReady}
              onClick={() => void submitAction("approve_dual")}
              className="w-full rounded-xl border border-[#d4a054]/60 bg-[#241a10] px-4 py-3 text-sm font-medium text-[#f0c36a] hover:bg-[#332415] disabled:opacity-40 sm:w-auto"
            >
              {busyAction === "approve_dual"
                ? "Confirmando ambos..."
                : "Confirmar ambos (aguardar assistente)"}
            </button>
            <button
              type="button"
              disabled={busyAction !== null || !dualCheckboxesReady}
              onClick={() => void submitAction("approve_dual_and_execute")}
              className="w-full rounded-xl bg-[#c45c26] px-5 py-3 text-sm font-semibold text-white shadow hover:bg-[#d9692f] disabled:opacity-40 sm:w-auto"
            >
              {busyAction === "approve_dual_and_execute"
                ? "Aplicando Anyspell (+15 min)..."
                : "Confirmar ambos e aplicar +15 min agora"}
            </button>
          </>
        )}
      </section>

      <p className="break-all font-mono text-[10px] text-[#7c6a56]">
        quoteId: {quote.quoteId} · previewHash: {quote.previewHash}
      </p>
    </main>
  );
}
