"use client";

import { useEffect, useMemo, useState } from "react";
import type {
  GmProposedRewards,
  GmSessionRecap,
  GmSessionRecapPlayerView,
  GmSettlement,
} from "@/lib/game/gm-campaign/prep";
import {
  ABSENCE_LOOT_POLICY_LABELS,
  ABSENCE_XP_POLICY_LABELS,
  computeSessionSettlementPreview,
  DEFAULT_SUGGESTED_ABSENCE_REWARD_POLICY,
  normalizeCampaignAbsenceRewardPolicy,
  SETTLEMENT_BUCKET_LABELS,
  type GmAbsenceLootPolicy,
  type GmAbsenceXpPolicy,
  type GmCampaignAbsenceRewardPolicy,
  type GmSessionParticipationRecord,
  type PublicSessionParticipationView,
} from "@/lib/game/gm-campaign/session-participation";
import type { McpSessionRecapDraftPayload } from "@/lib/game/gm-copilot/proposals";
import { gmFetch } from "./client-api";

interface CopilotRecapDraftDto {
  id: string;
  campaignId: string;
  sessionId: string;
  status: "draft" | "loaded" | "dismissed";
  payload: McpSessionRecapDraftPayload;
  createdAt: string;
  expiresAt: string;
}

interface SessionWrapUpModalProps {
  campaignId: string;
  sessionId: string;
  isGm: boolean;
  sessionClosed: boolean;
  chapters?: Array<{ id: string; chapterNumber: number; title: string; status: string }>;
  proposedRewards?: GmProposedRewards;
  members?: Array<{
    userId: string;
    role: string;
    alias: string;
    heroId: string | null;
    heroName: string | null;
    participation?: PublicSessionParticipationView | null;
  }>;
  absenceRewardPolicy?: GmCampaignAbsenceRewardPolicy | null;
  onCloseSession?: () => Promise<void>;
  onDismiss: () => void;
}

export function SessionWrapUpModal({
  campaignId,
  sessionId,
  isGm,
  sessionClosed,
  chapters = [],
  proposedRewards,
  members = [],
  absenceRewardPolicy = null,
  onCloseSession,
  onDismiss,
}: SessionWrapUpModalProps) {
  const [tab, setTab] = useState<"recap" | "settlement">("recap");
  const [recaps, setRecaps] = useState<Array<GmSessionRecap | GmSessionRecapPlayerView>>([]);
  const [settlements, setSettlements] = useState<GmSettlement[]>([]);
  const [copilotDrafts, setCopilotDrafts] = useState<CopilotRecapDraftDto[]>([]);
  const [loading, setLoading] = useState(true);

  // Recap form (versionado, sem mutar a sessão fechada)
  const [summaryPublic, setSummaryPublic] = useState("");
  const [gmNotes, setGmNotes] = useState("");
  const [decisionsText, setDecisionsText] = useState("");
  const [worldChangesText, setWorldChangesText] = useState("");
  const [nextSessionHook, setNextSessionHook] = useState("");
  const [chapterId, setChapterId] = useState("");
  const [markChapterStatus, setMarkChapterStatus] = useState<"" | "in_progress" | "completed">("");
  const [updateWhereWeAre, setUpdateWhereWeAre] = useState("");
  const [updateNextSessionNote, setUpdateNextSessionNote] = useState("");

  // Settlement idempotente
  const [settlementKey, setSettlementKey] = useState(`sess-${sessionId.slice(0, 8)}-final`);
  const [xpEach, setXpEach] = useState(proposedRewards?.xpEach ?? 0);
  const [goldGpEach, setGoldGpEach] = useState(proposedRewards?.goldGpEach ?? 0);
  const [itemsText, setItemsText] = useState((proposedRewards?.items ?? []).join(", "));
  const [canonicalItemsText, setCanonicalItemsText] = useState("");
  const [settlementNotes, setSettlementNotes] = useState(proposedRewards?.notes ?? "");
  const normalizedCampaignPolicy = normalizeCampaignAbsenceRewardPolicy(absenceRewardPolicy);
  const [overridePolicy, setOverridePolicy] = useState<GmCampaignAbsenceRewardPolicy>(
    () => normalizedCampaignPolicy ?? { ...DEFAULT_SUGGESTED_ABSENCE_REWARD_POLICY },
  );
  const [confirmedUnconfiguredPolicy, setConfirmedUnconfiguredPolicy] = useState(false);

  const rewardPreview = useMemo(() => {
    const heroEntries = members
      .filter((m) => m.heroId && m.heroName)
      .map((m) => ({
        heroId: m.heroId!,
        heroName: m.heroName!,
        ownerUserId: m.userId,
        ownerAlias: m.alias,
      }));
    const partMap = new Map<string, GmSessionParticipationRecord>();
    for (const m of members) {
      if (!m.heroId || !m.participation) continue;
      const p = m.participation;
      partMap.set(m.heroId, {
        sessionId,
        campaignId,
        gmHeroId: p.gmHeroId,
        ownerUserId: p.ownerUserId,
        mode: p.mode,
        deferredAfterRunId: p.deferredExclusionActive ? "active" : null,
        coverageController: p.coverageController,
        coverageAiTactic: p.coverageAiTactic,
        coverageAllowedResources: p.coverageAllowedResources ?? null,
        coveragePolicyVersion: null,
        wasEverExcluded: p.wasEverExcluded,
        wasEverCovered: p.wasEverCovered,
        reason: p.reason,
        decidedByUserId: "",
        decidedAtMs: 0,
        lateArrivalDetectedAtMs: p.lateArrivalDetectedAt
          ? Date.parse(p.lateArrivalDetectedAt)
          : null,
        lateArrivalAcknowledgedAtMs: null,
        rejoinedAtMs: p.rejoinedAt ? Date.parse(p.rejoinedAt) : null,
        revision: p.revision,
      });
    }
    return computeSessionSettlementPreview({
      heroes: heroEntries,
      participationByHeroId: partMap,
      xpEach: Math.max(0, Math.round(xpEach)),
      goldGpEach: Math.max(0, Math.round(goldGpEach)),
      campaignPolicy: normalizedCampaignPolicy,
      policyOverride: normalizedCampaignPolicy ? null : overridePolicy,
    });
  }, [
    members,
    sessionId,
    campaignId,
    xpEach,
    goldGpEach,
    normalizedCampaignPolicy,
    overridePolicy,
  ]);
  const needsExplicitRewardPolicyConfirm =
    rewardPreview.hasNonStandardParticipants && normalizedCampaignPolicy === null;

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      gmFetch<Array<GmSessionRecap | GmSessionRecapPlayerView>>(
        `/api/mesa/${campaignId}/sessoes/${sessionId}/recap`,
      ),
      gmFetch<GmSettlement[]>(
        `/api/mesa/${campaignId}/sessoes/${sessionId}/settlement`,
      ),
      isGm
        ? gmFetch<{ drafts: CopilotRecapDraftDto[] }>(
            `/api/mesa/${campaignId}/sessoes/${sessionId}/recap-draft`,
          ).catch(() => ({ drafts: [] as CopilotRecapDraftDto[] }))
        : Promise.resolve({ drafts: [] as CopilotRecapDraftDto[] }),
    ])
      .then(([r, s, d]) => {
        if (!active) return;
        setRecaps(r);
        setSettlements(s);
        setCopilotDrafts(d.drafts ?? []);
        const latest = r[0];
        if (latest) {
          setSummaryPublic(latest.summaryPublic);
          setDecisionsText(latest.decisions.join("\n"));
          setWorldChangesText(latest.worldChanges.join("\n"));
          setNextSessionHook(latest.nextSessionHook);
          if ("gmNotes" in latest && latest.gmNotes) setGmNotes(latest.gmNotes);
          if ("chapterId" in latest && latest.chapterId) setChapterId(latest.chapterId);
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Erro ao carregar pós-sessão.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [campaignId, sessionId, isGm]);

  async function handleLoadCopilotDraft(draft: CopilotRecapDraftDto) {
    const p = draft.payload;
    setSummaryPublic(p.summaryPublic);
    setGmNotes(p.gmNotes ?? "");
    setDecisionsText((p.decisions ?? []).join("\n"));
    setWorldChangesText((p.worldChanges ?? []).join("\n"));
    setNextSessionHook(p.nextSessionHook ?? "");
    if (p.chapterId && chapters.some((c) => c.id === p.chapterId)) {
      setChapterId(p.chapterId);
    }
    if (p.updateWhereWeAre) setUpdateWhereWeAre(p.updateWhereWeAre);
    if (p.updateNextSessionNote) setUpdateNextSessionNote(p.updateNextSessionNote);
    setFeedback(
      "Rascunho do Copiloto carregado no formulário. Revise os campos e clique em Salvar para publicar aos jogadores.",
    );
    try {
      await gmFetch(`/api/mesa/${campaignId}/sessoes/${sessionId}/recap-draft`, {
        method: "POST",
        json: { draftId: draft.id, action: "mark_loaded" },
      });
      setCopilotDrafts((prev) =>
        prev.map((d) => (d.id === draft.id ? { ...d, status: "loaded" } : d)),
      );
    } catch {
      // Não bloqueia edição local se falhar marcação
    }
  }

  async function handleDismissCopilotDraft(draftId: string) {
    try {
      await gmFetch(`/api/mesa/${campaignId}/sessoes/${sessionId}/recap-draft`, {
        method: "POST",
        json: { draftId, action: "dismiss" },
      });
      setCopilotDrafts((prev) => prev.filter((d) => d.id !== draftId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao descartar rascunho.");
    }
  }

  async function refresh() {
    const [r, s] = await Promise.all([
      gmFetch<Array<GmSessionRecap | GmSessionRecapPlayerView>>(
        `/api/mesa/${campaignId}/sessoes/${sessionId}/recap`,
      ),
      gmFetch<GmSettlement[]>(
        `/api/mesa/${campaignId}/sessoes/${sessionId}/settlement`,
      ),
    ]);
    setRecaps(r);
    setSettlements(s);
  }

  async function handleSaveRecap(e: React.FormEvent) {
    e.preventDefault();
    if (!summaryPublic.trim()) return;
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const lines = (raw: string) =>
        raw
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean);
      const saved = await gmFetch<GmSessionRecap>(
        `/api/mesa/${campaignId}/sessoes/${sessionId}/recap`,
        {
          method: "POST",
          json: {
            summaryPublic: summaryPublic.trim(),
            gmNotes: gmNotes.trim() || undefined,
            decisions: lines(decisionsText),
            worldChanges: lines(worldChangesText),
            nextSessionHook: nextSessionHook.trim(),
            chapterId: chapterId || null,
            ...(markChapterStatus ? { markChapterStatus } : {}),
            ...(updateWhereWeAre.trim() ? { updateWhereWeAre: updateWhereWeAre.trim() } : {}),
            ...(updateNextSessionNote.trim()
              ? { updateNextSessionNote: updateNextSessionNote.trim() }
              : {}),
          },
        },
      );
      setFeedback(
        `Recap v${saved.version} salvo em revisão imutável (a sessão encerrada permanece íntegra).`,
      );
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar recap.");
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmSettlement(e: React.FormEvent) {
    e.preventDefault();
    if (!settlementKey.trim()) return;
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const items = itemsText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const canonicalItemIds = canonicalItemsText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await gmFetch<{ settlement: GmSettlement; alreadyApplied: boolean }>(
        `/api/mesa/${campaignId}/sessoes/${sessionId}/settlement`,
        {
          method: "POST",
          json: {
            settlementKey: settlementKey.trim(),
            xpEach: Math.max(0, Math.round(xpEach)),
            goldGpEach: Math.max(0, Math.round(goldGpEach)),
            items,
            ...(canonicalItemIds.length > 0 ? { canonicalItemIds } : {}),
            ...(needsExplicitRewardPolicyConfirm ? { policyOverride: overridePolicy } : {}),
            notes: settlementNotes.trim(),
          },
        },
      );
      if (res.alreadyApplied) {
        setFeedback(
          `Chave "${res.settlement.settlementKey}" já foi aplicada anteriormente — nenhuma recompensa duplicada foi concedida.`,
        );
      } else {
        setFeedback(
          `Recompensa confirmada (+${res.settlement.xpEach} XP, +${res.settlement.goldGpEach} PO) aplicada a ${res.settlement.appliedToHeroIds.length} herói(s).`,
        );
      }
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao confirmar recompensas.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-6">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#d4a054]/60 bg-[#1a120e] text-xs text-[#f3e6d0]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#3a2a1c] bg-[#221812] px-4 py-3">
          <div>
            <h3 className="text-sm font-semibold text-[#f0c36a]">
              Pós-Sessão · Recap Versionado & Recompensas
            </h3>
            <p className="text-[11px] text-[#b9a48a]">
              {sessionClosed
                ? "Sessão encerrada (imutável). Novos recaps geram revisões v1, v2... sem alterar o histórico."
                : "Registre o recap, confirme recompensas sem duplicação e encerre a sessão quando desejar."}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {isGm && !sessionClosed && onCloseSession && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void onCloseSession()}
                className="rounded-lg border border-red-700/70 bg-red-950/40 px-3 py-1.5 text-[11px] font-semibold text-red-200 hover:bg-red-900/50"
              >
                Encerrar sessão agora
              </button>
            )}
            <button
              type="button"
              onClick={onDismiss}
              className="rounded-lg border border-[#3a2a1c] px-2.5 py-1.5 text-[#b9a48a] hover:text-white"
            >
              Fechar ✕
            </button>
          </div>
        </div>

        <div className="flex border-b border-[#3a2a1c] bg-[#16100c] p-1.5">
          <button
            type="button"
            onClick={() => setTab("recap")}
            className={`flex-1 rounded-lg py-1.5 font-medium ${
              tab === "recap" ? "bg-[#c45c26] text-white" : "text-[#b9a48a]"
            }`}
          >
            Recap & Posição Narrativa ({recaps.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("settlement")}
            className={`flex-1 rounded-lg py-1.5 font-medium ${
              tab === "settlement" ? "bg-[#c45c26] text-white" : "text-[#b9a48a]"
            }`}
          >
            Recompensas / XP / Ouro ({settlements.length})
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
          {error && (
            <div className="rounded-xl border border-red-700/60 bg-red-950/40 px-3 py-2 text-red-200">
              {error}
            </div>
          )}
          {feedback && (
            <div className="rounded-xl border border-emerald-700/60 bg-emerald-950/40 px-3 py-2 text-emerald-200">
              {feedback}
            </div>
          )}

          {isGm &&
            !sessionClosed &&
            needsExplicitRewardPolicyConfirm &&
            settlements.length === 0 && (
              <div className="space-y-1.5 rounded-xl border border-amber-700/60 bg-amber-950/35 px-3 py-2.5 text-[11px] text-amber-100">
                <p className="font-semibold text-amber-200">
                  Destino das recompensas para ausentes ainda não configurado na campanha
                </p>
                <p>
                  {tab === "settlement" ? (
                    <>Revise e confirme abaixo quem receberá XP e espólio </>
                  ) : (
                    <>
                      Antes de encerrar a sessão, revise na aba{" "}
                      <button
                        type="button"
                        onClick={() => setTab("settlement")}
                        className="font-semibold underline hover:text-white"
                      >
                        Recompensas / XP / Ouro
                      </button>{" "}
                      quem receberá XP e espólio{" "}
                    </>
                  )}
                  ({rewardPreview.distribution.entries
                    .map(
                      (e) =>
                        `${e.heroName}: ${SETTLEMENT_BUCKET_LABELS[e.bucket]}${
                          e.excluded ? " (sem recompensa)" : ""
                        }`,
                    )
                    .join(" · ")}
                  ). Registros já liquidados permanecem preservados.
                </p>
              </div>
            )}

          {loading ? (
            <p className="text-[#8f7b65]">Carregando registros...</p>
          ) : tab === "recap" ? (
            <>
              {isGm && copilotDrafts.length > 0 && (
                <div className="space-y-2 rounded-xl border border-amber-700/50 bg-amber-950/20 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-amber-300">
                        Rascunho de Pós-Sessão do Copiloto (privado do Mestre)
                      </p>
                      <p className="text-[11px] text-[#c9b49a]">
                        Salvo em {new Date(copilotDrafts[0]!.createdAt).toLocaleString("pt-BR")} ·
                        invisível aos jogadores até você revisar e salvar abaixo.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleLoadCopilotDraft(copilotDrafts[0]!)}
                        className="rounded-lg bg-amber-600 px-3 py-1.5 text-[11px] font-semibold text-[#140f0c] hover:bg-amber-500 disabled:opacity-50"
                      >
                        Carregar rascunho do Copiloto
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDismissCopilotDraft(copilotDrafts[0]!.id)}
                        className="rounded-lg border border-[#4a3623] px-2.5 py-1.5 text-[11px] text-[#b9a48a] hover:text-white disabled:opacity-50"
                      >
                        Descartar
                      </button>
                    </div>
                  </div>
                </div>
              )}
              {isGm && (
                <form onSubmit={handleSaveRecap} className="space-y-3 rounded-xl border border-[#3a2a1c] bg-[#221812] p-4">
                  <label className="flex flex-col gap-1 text-[#b9a48a]">
                    Recap público da sessão *
                    <textarea
                      required
                      rows={4}
                      value={summaryPublic}
                      onChange={(e) => setSummaryPublic(e.target.value)}
                      placeholder="O que aconteceu de fato na mesa hoje..."
                      className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-[#f3e6d0]"
                    />
                  </label>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="flex flex-col gap-1 text-[#b9a48a]">
                      Decisões importantes do grupo (1 por linha)
                      <textarea
                        rows={2}
                        value={decisionsText}
                        onChange={(e) => setDecisionsText(e.target.value)}
                        className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-[#f3e6d0]"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-[#b9a48a]">
                      Mudanças no mundo / NPCs (1 por linha)
                      <textarea
                        rows={2}
                        value={worldChangesText}
                        onChange={(e) => setWorldChangesText(e.target.value)}
                        className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-[#f3e6d0]"
                      />
                    </label>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="flex flex-col gap-1 text-[#b9a48a]">
                      Atualizar &ldquo;Onde estamos&rdquo; na Visão Geral
                      <input
                        value={updateWhereWeAre}
                        onChange={(e) => setUpdateWhereWeAre(e.target.value)}
                        placeholder="Ex.: Diante da porta lacrada do 2º nível..."
                        className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-[#f3e6d0]"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-[#b9a48a]">
                      Nota da próxima sessão
                      <input
                        value={updateNextSessionNote}
                        onChange={(e) => setUpdateNextSessionNote(e.target.value)}
                        placeholder="Ex.: Após 10/01/2027"
                        className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-[#f3e6d0]"
                      />
                    </label>
                  </div>
                  {chapters.length > 0 && (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="flex flex-col gap-1 text-[#b9a48a]">
                        Capítulo relacionado
                        <select
                          value={chapterId}
                          onChange={(e) => setChapterId(e.target.value)}
                          className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-[#f3e6d0]"
                        >
                          <option value="">Não alterar capítulo</option>
                          {chapters.map((c) => (
                            <option key={c.id} value={c.id}>
                              Cap. {c.chapterNumber} · {c.title} ({c.status})
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="flex flex-col gap-1 text-[#b9a48a]">
                        Atualizar status do capítulo
                        <select
                          value={markChapterStatus}
                          onChange={(e) =>
                            setMarkChapterStatus(
                              e.target.value as "" | "in_progress" | "completed",
                            )
                          }
                          className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-[#f3e6d0]"
                        >
                          <option value="">Manter como está</option>
                          <option value="in_progress">Marcar em andamento</option>
                          <option value="completed">Marcar concluído</option>
                        </select>
                      </label>
                    </div>
                  )}
                  <label className="flex flex-col gap-1 text-[#b9a48a]">
                    Gancho para próxima sessão
                    <input
                      value={nextSessionHook}
                      onChange={(e) => setNextSessionHook(e.target.value)}
                      className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-[#f3e6d0]"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-[#b9a48a]">
                    Notas privadas do mestre (nunca enviadas aos jogadores)
                    <textarea
                      rows={2}
                      value={gmNotes}
                      onChange={(e) => setGmNotes(e.target.value)}
                      className="rounded-lg border border-purple-900/50 bg-[#140f0c] px-2.5 py-1.5 text-[#f3e6d0]"
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={busy}
                    className="rounded-lg bg-[#c45c26] px-4 py-2 font-semibold text-white hover:bg-[#d9692f] disabled:opacity-50"
                  >
                    {busy ? "Salvando..." : `Salvar nova revisão do recap (v${recaps.length + 1})`}
                  </button>
                </form>
              )}

              <div className="space-y-2">
                <p className="font-semibold text-[#d4a054]">Revisões salvas</p>
                {recaps.length === 0 ? (
                  <p className="text-[#8f7b65]">Nenhum recap salvo para esta sessão ainda.</p>
                ) : (
                  recaps.map((r) => (
                    <article
                      key={r.id}
                      className="space-y-1.5 rounded-xl border border-[#3a2a1c] bg-[#16100c] p-3"
                    >
                      <div className="flex items-center justify-between text-[11px] text-[#8f7b65]">
                        <strong className="text-[#f0c36a]">Recap v{r.version}</strong>
                        <span>{new Date(r.createdAt).toLocaleString("pt-BR")}</span>
                      </div>
                      <p className="whitespace-pre-line text-[#e6d7be]">{r.summaryPublic}</p>
                      {r.decisions.length > 0 && (
                        <p className="text-[11px] text-[#b9a48a]">
                          <strong>Decisões:</strong> {r.decisions.join(" · ")}
                        </p>
                      )}
                      {r.nextSessionHook && (
                        <p className="text-[11px] text-emerald-300">
                          <strong>Próximo gancho:</strong> {r.nextSessionHook}
                        </p>
                      )}
                      {isGm && "gmNotes" in r && r.gmNotes && (
                        <p className="rounded border border-purple-900/50 bg-purple-950/20 p-2 text-[11px] text-purple-200">
                          <strong>[GM]</strong> {r.gmNotes}
                        </p>
                      )}
                    </article>
                  ))
                )}
              </div>
            </>
          ) : (
            <>
              {isGm && (
                <form
                  onSubmit={handleConfirmSettlement}
                  className="space-y-3 rounded-xl border border-[#3a2a1c] bg-[#221812] p-4"
                >
                  <p className="text-[11px] text-[#b9a48a]">
                    Cada confirmação usa uma chave única por sessão — reenviar a mesma chave nunca
                    duplica XP nem ouro nas fichas dos heróis.
                  </p>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <label className="flex flex-col gap-1 text-[#b9a48a]">
                      Chave idempotente *
                      <input
                        required
                        minLength={4}
                        value={settlementKey}
                        onChange={(e) => setSettlementKey(e.target.value)}
                        className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-[#f3e6d0]"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-[#b9a48a]">
                      XP por herói
                      <input
                        type="number"
                        min={0}
                        value={xpEach}
                        onChange={(e) => setXpEach(Number(e.target.value) || 0)}
                        className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-[#f3e6d0]"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-[#b9a48a]">
                      Ouro (PO) por herói
                      <input
                        type="number"
                        min={0}
                        value={goldGpEach}
                        onChange={(e) => setGoldGpEach(Number(e.target.value) || 0)}
                        className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-[#f3e6d0]"
                      />
                    </label>
                  </div>
                  <label className="flex flex-col gap-1 text-[#b9a48a]">
                    Itens / tesouros registrados (texto livre, separados por vírgula)
                    <input
                      value={itemsText}
                      onChange={(e) => setItemsText(e.target.value)}
                      className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-[#f3e6d0]"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-[#b9a48a]">
                    IDs canônicos do compêndio para adicionar à mochila de cada herói (opcional)
                    <input
                      value={canonicalItemsText}
                      onChange={(e) => setCanonicalItemsText(e.target.value)}
                      placeholder="Ex.: potion-cure-light, sunrod"
                      className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-[#f3e6d0]"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-[#b9a48a]">
                    Observações
                    <input
                      value={settlementNotes}
                      onChange={(e) => setSettlementNotes(e.target.value)}
                      className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-[#f3e6d0]"
                    />
                  </label>
                  {rewardPreview.distribution.entries.length > 0 && (
                    <div className="space-y-2 rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-semibold text-[#f0c36a]">
                          Destino das recompensas por integrante
                        </p>
                        <span className="text-[10px] text-[#b9a48a]">
                          {normalizedCampaignPolicy
                            ? "Política da campanha aplicada"
                            : rewardPreview.hasNonStandardParticipants
                              ? "Sem regra salva na campanha — confirme abaixo"
                              : "Todos presentes"}
                        </span>
                      </div>

                      {needsExplicitRewardPolicyConfirm && (
                        <div className="grid gap-2 border-b border-[#2c2017] pb-2.5 sm:grid-cols-3 text-[11px]">
                          {(
                            [
                              ["Fora da sessão", "excludedXp", "excludedLoot"],
                              ["Cobertura autorizada", "coveredXp", "coveredLoot"],
                              ["Chegada tardia", "lateJoinXp", "lateJoinLoot"],
                            ] as const
                          ).map(([label, xpField, lootField]) => (
                            <div key={xpField} className="space-y-1">
                              <p className="font-medium text-amber-200">{label}</p>
                              <select
                                value={overridePolicy[xpField]}
                                onChange={(e) =>
                                  setOverridePolicy((prev) => ({
                                    ...prev,
                                    [xpField]: e.target.value as GmAbsenceXpPolicy,
                                  }))
                                }
                                className="w-full rounded border border-[#3a2a1c] bg-[#1d140f] px-1.5 py-1 text-[11px] text-[#f3e6d0]"
                              >
                                {(
                                  Object.keys(ABSENCE_XP_POLICY_LABELS) as GmAbsenceXpPolicy[]
                                ).map((k) => (
                                  <option key={k} value={k}>
                                    {ABSENCE_XP_POLICY_LABELS[k]}
                                  </option>
                                ))}
                              </select>
                              <select
                                value={overridePolicy[lootField]}
                                onChange={(e) =>
                                  setOverridePolicy((prev) => ({
                                    ...prev,
                                    [lootField]: e.target.value as GmAbsenceLootPolicy,
                                  }))
                                }
                                className="w-full rounded border border-[#3a2a1c] bg-[#1d140f] px-1.5 py-1 text-[11px] text-[#f3e6d0]"
                              >
                                {(
                                  Object.keys(
                                    ABSENCE_LOOT_POLICY_LABELS,
                                  ) as GmAbsenceLootPolicy[]
                                ).map((k) => (
                                  <option key={k} value={k}>
                                    {ABSENCE_LOOT_POLICY_LABELS[k]}
                                  </option>
                                ))}
                              </select>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="space-y-1 text-[11px]">
                        {rewardPreview.distribution.entries.map((entry) => (
                          <div
                            key={entry.heroId}
                            className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#2a1f16] bg-[#1a120e] px-2.5 py-1.5"
                          >
                            <span>
                              <strong className="text-[#f3e6d0]">{entry.heroName}</strong>{" "}
                              <span className="text-[#8f7b65]">
                                ({SETTLEMENT_BUCKET_LABELS[entry.bucket]})
                              </span>
                            </span>
                            <span
                              className={
                                entry.excluded ? "text-zinc-400" : "font-medium text-emerald-300"
                              }
                            >
                              {entry.excluded
                                ? "Sem recompensa nesta sessão"
                                : `+${entry.xpAwarded} XP · +${entry.goldGpAwarded} PO${
                                    entry.receivesItems ? " · itens" : " · sem itens"
                                  }`}
                            </span>
                          </div>
                        ))}
                      </div>

                      {needsExplicitRewardPolicyConfirm && (
                        <label className="flex items-center gap-2 pt-1 text-[11px] text-amber-200">
                          <input
                            type="checkbox"
                            checked={confirmedUnconfiguredPolicy}
                            onChange={(e) => setConfirmedUnconfiguredPolicy(e.target.checked)}
                            className="accent-[#c45c26]"
                          />
                          Confirmo o destino das recompensas acima para esta sessão.
                        </label>
                      )}
                    </div>
                  )}
                  <button
                    type="submit"
                    disabled={
                      busy ||
                      (needsExplicitRewardPolicyConfirm && !confirmedUnconfiguredPolicy)
                    }
                    className="rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white hover:bg-emerald-600 disabled:opacity-50"
                  >
                    {busy ? "Aplicando..." : "Confirmar recompensas aos heróis"}
                  </button>
                </form>
              )}

              <div className="space-y-2">
                <p className="font-semibold text-[#d4a054]">Recompensas confirmadas</p>
                {settlements.length === 0 ? (
                  <p className="text-[#8f7b65]">Nenhuma recompensa confirmada ainda.</p>
                ) : (
                  settlements.map((s) => (
                    <div
                      key={s.id}
                      className="rounded-xl border border-emerald-900/50 bg-[#16100c] p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <strong className="text-emerald-300">
                          +{s.xpEach} XP · +{s.goldGpEach} PO / herói
                        </strong>
                        <span className="text-[10px] text-[#8f7b65]">
                          Chave: {s.settlementKey} · {s.appliedToHeroIds.length} herói(s)
                        </span>
                      </div>
                      {s.items.length > 0 && (
                        <p className="mt-1 text-[#d6c3a9]">Tesouros: {s.items.join(", ")}</p>
                      )}
                      {s.distribution && s.distribution.entries.length > 0 && (
                        <div className="mt-1.5 space-y-0.5 border-t border-[#2a1f16] pt-1.5 text-[10px] text-[#b9a48a]">
                          {s.distribution.entries.map((e) => (
                            <p key={e.heroId}>
                              <strong className="text-[#e6d7be]">{e.heroName}</strong> (
                              {SETTLEMENT_BUCKET_LABELS[e.bucket]}):{" "}
                              {e.excluded
                                ? "excluído"
                                : `+${e.xpAwarded} XP, +${e.goldGpAwarded} PO${
                                    e.receivesItems ? ", itens" : ""
                                  }`}
                            </p>
                          ))}
                        </div>
                      )}
                      {s.notes && <p className="mt-0.5 text-[11px] text-[#8f7b65]">{s.notes}</p>}
                    </div>
                  ))
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
