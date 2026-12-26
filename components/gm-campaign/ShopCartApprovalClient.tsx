"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { gmFetch } from "./client-api";

interface QuoteOperationSummary {
  index: number;
  action: string;
  ok: boolean;
  labelPt: string;
  itemId?: string;
  quantity?: number;
  deltaCp: number;
  slot?: string | null;
  support?: string;
  limitationsPt?: string | null;
  displacedItem?: {
    itemId: string;
    instanceId: string | null;
    slot: string;
    movedToBag: true;
  } | null;
}

interface QuoteStatSnapshot {
  hp: number;
  ac: number;
  touchAc: number;
  flatFootedAc: number;
  bab: number;
  attack: number;
  saves: { fort: number; ref: number; will: number };
  scores: { str: number; dex: number; con: number; int: number; wis: number; cha: number };
  turnUndeadPerDay: number | null;
}

interface QuoteDetailResponse {
  quoteId: string;
  clientId: string;
  clientName: string;
  contextType: "global" | "gm_hero";
  characterId: string;
  characterName: string;
  campaignId: string | null;
  campaignTitle: string | null;
  actorRole: "owner" | "gm";
  expectedRevision: number;
  previewHash: string;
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
    blockedReason?: string;
    nextEntryNotice: string;
  } | null;
  summary: {
    balanceBeforeCp: number;
    balanceAfterCp: number;
    grossSpendCp: number;
    grossRefundCp: number;
    netDeltaCp: number;
    budgetCheck?: {
      maxBudgetCp: number | null;
      ownerMaxCartCp: number | null;
      withinBudget: boolean;
    };
    operations: QuoteOperationSummary[];
    slotChanges: Array<{
      slot: string;
      slotLabelPt: string;
      beforeItemId: string | null;
      afterItemId: string | null;
    }>;
    slotConflicts: Array<{
      slot: string;
      slotLabelPt: string;
      previousItemId: string;
      nextItemId: string;
      resolution: string;
    }>;
    effectsAndLimitations: Array<{
      itemId: string;
      namePt: string;
      support: string;
      limitationsPt: string | null;
      wildShapeNotePt: string;
    }>;
    statBefore: QuoteStatSnapshot;
    statAfter: QuoteStatSnapshot;
    warnings: string[];
    isolationNote?: string;
  };
  approvedAt: string | null;
  rejectedAt: string | null;
  executedAt: string | null;
  executionReceipt: Record<string, unknown> | null;
  expiresAt: string;
  createdAt: string;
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
    label: "Automatizado",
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
  buy: "Compra",
  "compose-buy": "Forja",
  "scroll-buy": "Pergaminho",
  sell: "Venda",
  equip: "Equipar",
  unequip: "Desequipar",
};

const STATUS_BANNER: Record<
  QuoteDetailResponse["status"],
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
    label: "Obsoleta (ficha ou política mudou)",
    className: "border-amber-700/60 bg-amber-950/50 text-amber-200",
  },
};

export function ShopCartApprovalClient({ quoteId }: { quoteId: string }) {
  const [quote, setQuote] = useState<QuoteDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<
    "approve" | "approve_and_execute" | "reject" | null
  >(null);

  async function reloadQuote() {
    try {
      const data = await gmFetch<QuoteDetailResponse>(
        `/api/mesa/conexoes-ia/cesta/${encodeURIComponent(quoteId)}`,
      );
      setQuote(data);
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Não foi possível carregar esta cesta.",
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    gmFetch<QuoteDetailResponse>(
      `/api/mesa/conexoes-ia/cesta/${encodeURIComponent(quoteId)}`,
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
            : "Não foi possível carregar esta cesta.",
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [quoteId]);

  async function submitAction(action: "approve" | "approve_and_execute" | "reject") {
    if (busyAction) return;
    setBusyAction(action);
    setError(null);
    setNotice(null);
    try {
      const res = await gmFetch<{
        ok: true;
        status: string;
        receipt?: Record<string, unknown>;
      }>(`/api/mesa/conexoes-ia/cesta/${encodeURIComponent(quoteId)}`, {
        method: "POST",
        json: { action },
      });
      if (res.status === "executed") {
        setNotice(
          "Cesta aprovada e executada atomicamente no servidor! Você já pode voltar ao assistente ou à ficha.",
        );
      } else if (res.status === "approved") {
        setNotice(
          "Cesta aprovada! Agora informe ao assistente MCP para concluir execute_character_shop_cart.",
        );
      } else {
        setNotice("Cesta recusada. Nenhuma alteração foi feita na ficha.");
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
        Carregando proposta de cesta da Loja MCP...
      </main>
    );
  }

  if (!quote) {
    return (
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-12">
        <div className="rounded-xl border border-red-700/60 bg-red-950/40 px-4 py-3 text-sm text-red-200">
          {error ?? "Proposta de cesta não encontrada."}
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
  const statusInfo = STATUS_BANNER[quote.status];
  const canConfirm =
    (quote.status === "pending_approval" || quote.status === "approved") &&
    !quote.liveStaleReason &&
    quote.activeState?.canModifyNow !== false;
  const canReject =
    quote.status === "pending_approval" || quote.status === "approved";

  const abilityKeys = ["str", "dex", "con", "int", "wis", "cha"] as const;
  const abilityLabels: Record<(typeof abilityKeys)[number], string> = {
    str: "FOR",
    dex: "DES",
    con: "CON",
    int: "INT",
    wis: "SAB",
    cha: "CAR",
  };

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
            Confirmar Cesta de Loja & Equipamento
          </h1>
          <span
            className={`rounded-full border px-3 py-1 text-xs font-medium ${statusInfo.className}`}
          >
            {statusInfo.label}
          </span>
        </div>
        <p className="text-xs text-[#b9a48a] sm:text-sm">
          Revise o personagem, o contexto, os itens e o saldo antes/depois. Uma única confirmação
          autoriza toda a cesta de forma atômica (tudo ou nada).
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
          <strong>Cotação desatualizada:</strong> {quote.liveStaleReason} Solicite ao assistente
          uma nova prévia.
        </div>
      )}
      {quote.activeState && !quote.activeState.canModifyNow && (
        <div className="rounded-xl border border-amber-700/60 bg-amber-950/40 px-4 py-3 text-sm text-amber-200">
          <strong>Checkpoint seguro necessário:</strong> {quote.activeState.blockedReason}
        </div>
      )}

      {/* Identificação inequívoca do alvo e contexto */}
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
            {quote.actorRole === "owner" ? "Sua própria ficha" : "Ação como Mestre autorizado"}
          </span>
        </div>

        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-semibold text-[#f3e6d0]">{quote.characterName}</h2>
          <span className="font-mono text-[11px] text-[#8f7c66]">
            rev {quote.expectedRevision} · expira {formatDateTime(quote.expiresAt)}
          </span>
        </div>

        <p className="text-xs text-[#b9a48a]">
          Solicitado por <strong className="text-[#f3e6d0]">{quote.clientName}</strong> · ID da
          ficha: <code className="text-[#cbb89e]">{quote.characterId}</code>
        </p>
        {s.isolationNote && (
          <p className="text-[11px] text-[#8f7c66]">{s.isolationNote}</p>
        )}
      </section>

      {/* Resumo financeiro Antes / Depois */}
      <section className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-[#3a2a1c] bg-[#1a130e] p-4">
          <p className="text-[11px] uppercase tracking-wider text-[#b9a48a]">Saldo antes</p>
          <p className="mt-1 text-lg font-semibold text-[#f3e6d0]">
            {formatCpPt(s.balanceBeforeCp)}
          </p>
        </div>
        <div className="rounded-2xl border border-[#3a2a1c] bg-[#1a130e] p-4">
          <p className="text-[11px] uppercase tracking-wider text-[#b9a48a]">
            Movimentação líquida
          </p>
          <p
            className={`mt-1 text-lg font-semibold ${
              s.netDeltaCp < 0
                ? "text-amber-300"
                : s.netDeltaCp > 0
                  ? "text-emerald-300"
                  : "text-[#f3e6d0]"
            }`}
          >
            {s.netDeltaCp > 0 ? `+${formatCpPt(s.netDeltaCp)}` : formatCpPt(s.netDeltaCp)}
          </p>
          <p className="text-[11px] text-[#8f7c66]">
            Gasto {formatCpPt(s.grossSpendCp)} · Venda {formatCpPt(s.grossRefundCp)}
          </p>
        </div>
        <div className="rounded-2xl border border-[#d4a054]/40 bg-[#22170e] p-4">
          <p className="text-[11px] uppercase tracking-wider text-[#f0c36a]">Saldo depois</p>
          <p className="mt-1 text-lg font-semibold text-[#f3e6d0]">
            {formatCpPt(s.balanceAfterCp)}
          </p>
          {s.budgetCheck?.maxBudgetCp != null && (
            <p className="text-[11px] text-[#cbb89e]">
              Teto informado: {formatCpPt(s.budgetCheck.maxBudgetCp)}
            </p>
          )}
        </div>
      </section>

      {/* Operações da cesta */}
      <section className="rounded-2xl border border-[#3a2a1c] bg-[#1a130e] p-4 sm:p-5 space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-[#f0c36a]">
          Operações da cesta ({s.operations.length})
        </h2>
        <div className="divide-y divide-[#3a2a1c] rounded-xl border border-[#3a2a1c] bg-[#140f0c]">
          {s.operations.map((op) => {
            const badge = op.support ? SUPPORT_BADGE[op.support] : null;
            return (
              <div
                key={`${op.index}-${op.action}-${op.itemId ?? op.labelPt}`}
                className="flex flex-col gap-1.5 px-3.5 py-3 text-xs sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded bg-[#241a12] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[#f0c36a]">
                      {ACTION_LABEL[op.action] ?? op.action}
                    </span>
                    <span className="font-medium text-[#f3e6d0]">{op.labelPt}</span>
                    {op.slot && (
                      <span className="rounded bg-[#1f1914] px-1.5 py-0.5 text-[10px] text-[#cbb89e]">
                        slot: {op.slot}
                      </span>
                    )}
                    {badge && (
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                    )}
                  </div>
                  {op.displacedItem && (
                    <p className="text-[11px] text-amber-200">
                      Substituição segura: <code>{op.displacedItem.itemId}</code> devolvido à
                      mochila (não destruído).
                    </p>
                  )}
                  {op.limitationsPt && (
                    <p className="text-[11px] text-[#b9a48a]">{op.limitationsPt}</p>
                  )}
                </div>
                <div className="shrink-0 font-mono text-xs font-semibold text-[#f3e6d0]">
                  {op.deltaCp === 0
                    ? "0 PO"
                    : op.deltaCp > 0
                      ? `+${formatCpPt(op.deltaCp)}`
                      : formatCpPt(op.deltaCp)}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Impacto na ficha (Antes -> Depois) */}
      <section className="rounded-2xl border border-[#3a2a1c] bg-[#1a130e] p-4 sm:p-5 space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-[#f0c36a]">
          Impacto calculado na ficha (Antes → Depois)
        </h2>
        <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-4">
          <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-2.5">
            <span className="block text-[10px] uppercase text-[#b9a48a]">CA</span>
            <strong className="text-[#f3e6d0]">
              {s.statBefore.ac} → {s.statAfter.ac}
            </strong>
          </div>
          <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-2.5">
            <span className="block text-[10px] uppercase text-[#b9a48a]">PV Máx</span>
            <strong className="text-[#f3e6d0]">
              {s.statBefore.hp} → {s.statAfter.hp}
            </strong>
          </div>
          <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-2.5">
            <span className="block text-[10px] uppercase text-[#b9a48a]">Ataque</span>
            <strong className="text-[#f3e6d0]">
              +{s.statBefore.attack} → +{s.statAfter.attack}
            </strong>
          </div>
          <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-2.5">
            <span className="block text-[10px] uppercase text-[#b9a48a]">Fort / Ref / Von</span>
            <strong className="text-[#f3e6d0]">
              {s.statBefore.saves.fort !== s.statAfter.saves.fort ||
              s.statBefore.saves.ref !== s.statAfter.saves.ref ||
              s.statBefore.saves.will !== s.statAfter.saves.will
                ? `${s.statBefore.saves.fort}/${s.statBefore.saves.ref}/${s.statBefore.saves.will} → ${s.statAfter.saves.fort}/${s.statAfter.saves.ref}/${s.statAfter.saves.will}`
                : `${s.statAfter.saves.fort}/${s.statAfter.saves.ref}/${s.statAfter.saves.will}`}
            </strong>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 text-xs">
          {abilityKeys.map((k) => {
            const b = s.statBefore.scores[k];
            const a = s.statAfter.scores[k];
            if (a === b) return null;
            return (
              <span
                key={k}
                className="rounded-lg border border-emerald-700/50 bg-emerald-950/40 px-2.5 py-1 text-emerald-200"
              >
                {abilityLabels[k]}: {b} → {a} ({a > b ? `+${a - b}` : a - b})
              </span>
            );
          })}
          {s.statBefore.turnUndeadPerDay !== s.statAfter.turnUndeadPerDay && (
            <span className="rounded-lg border border-emerald-700/50 bg-emerald-950/40 px-2.5 py-1 text-emerald-200">
              Expulsar/dia: {s.statBefore.turnUndeadPerDay ?? 0} →{" "}
              {s.statAfter.turnUndeadPerDay ?? 0}
            </span>
          )}
        </div>

        {s.warnings.length > 0 && (
          <div className="rounded-xl border border-amber-700/50 bg-amber-950/30 p-3 text-xs text-amber-100 space-y-1">
            <p className="font-semibold text-amber-200">Avisos e limitações:</p>
            {s.warnings.map((w, idx) => (
              <p key={idx}>• {w}</p>
            ))}
          </div>
        )}
      </section>

      {/* Ações de confirmação em 1 clique */}
      <section className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end">
        {canReject && (
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void submitAction("reject")}
            className="w-full rounded-xl border border-red-700/60 bg-red-950/30 px-4 py-3 text-sm font-medium text-red-200 hover:bg-red-950/60 disabled:opacity-40 sm:w-auto"
          >
            {busyAction === "reject" ? "Recusando..." : "Recusar cesta"}
          </button>
        )}
        {canConfirm && quote.status === "pending_approval" && (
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
        {canConfirm && (
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void submitAction("approve_and_execute")}
            className="w-full rounded-xl bg-[#c45c26] px-5 py-3 text-sm font-semibold text-white shadow hover:bg-[#d9692f] disabled:opacity-40 sm:w-auto"
          >
            {busyAction === "approve_and_execute"
              ? "Executando cesta..."
              : "Aprovar e executar cesta agora"}
          </button>
        )}
      </section>

      <p className="break-all font-mono text-[10px] text-[#7c6a56]">
        quoteId: {quote.quoteId} · previewHash: {quote.previewHash}
      </p>
    </main>
  );
}
