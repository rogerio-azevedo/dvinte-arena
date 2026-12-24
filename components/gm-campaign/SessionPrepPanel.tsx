"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { GmChapter, GmNpc } from "@/lib/game/gm-campaign/organizer";
import type {
  GmPlanChecklistItem,
  GmScene,
  GmSessionPlan,
  GmSessionPlanStatus,
} from "@/lib/game/gm-campaign/prep";
import { gmFetch } from "./client-api";

interface SessionPrepPanelProps {
  campaignId: string;
  encounters: Array<{ id: string; title: string; latestRevisionNumber: number }>;
  initialPlanId?: string;
  onJumpToSection: (section: "scenes" | "encounters" | "chapters" | "sessions") => void;
  onSessionsChanged: () => Promise<void>;
}

const PLAN_STATUS_LABELS: Record<GmSessionPlanStatus, string> = {
  draft: "Rascunho",
  ready: "Pronta para mesa",
  live: "Ao vivo",
  closed: "Encerrada",
  cancelled: "Cancelada",
};

const PLAN_STATUS_STYLE: Record<GmSessionPlanStatus, string> = {
  draft: "bg-stone-800 text-stone-200",
  ready: "bg-emerald-950/70 text-emerald-200",
  live: "bg-[#c45c26]/30 text-[#f0c36a]",
  closed: "bg-sky-950/70 text-sky-200",
  cancelled: "bg-red-950/60 text-red-200",
};

export function SessionPrepPanel({
  campaignId,
  encounters,
  initialPlanId,
  onJumpToSection,
  onSessionsChanged,
}: SessionPrepPanelProps) {
  const router = useRouter();
  const lastOpenedPlanIdRef = useRef<string | null>(null);
  const [plans, setPlans] = useState<GmSessionPlan[]>([]);
  const [scenes, setScenes] = useState<GmScene[]>([]);
  const [chapters, setChapters] = useState<GmChapter[]>([]);
  const [npcs, setNpcs] = useState<GmNpc[]>([]);
  const [loading, setLoading] = useState(true);
  const [includeArchived, setIncludeArchived] = useState(false);

  // Editor de plano
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<GmSessionPlan | null>(null);
  const [title, setTitle] = useState("");
  const [scheduledForLabel, setScheduledForLabel] = useState("");
  const [chapterId, setChapterId] = useState("");
  const [status, setStatus] = useState<GmSessionPlanStatus>("draft");
  const [previousSummary, setPreviousSummary] = useState("");
  const [playerRecap, setPlayerRecap] = useState("");
  const [startingPoint, setStartingPoint] = useState("");
  const [sceneIds, setSceneIds] = useState<string[]>([]);
  const [objectivesText, setObjectivesText] = useState("");
  const [cluesText, setCluesText] = useState("");
  const [npcIds, setNpcIds] = useState<string[]>([]);
  const [encounterIds, setEncounterIds] = useState<string[]>([]);
  const [xpEach, setXpEach] = useState(0);
  const [goldGpEach, setGoldGpEach] = useState(0);
  const [rewardItemsText, setRewardItemsText] = useState("");
  const [rewardNotes, setRewardNotes] = useState("");
  const [checklist, setChecklist] = useState<GmPlanChecklistItem[]>([]);
  const [newCheckText, setNewCheckText] = useState("");
  const [gmNotes, setGmNotes] = useState("");

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const qs = includeArchived ? "?includeArchived=true" : "";
      const [pl, sc, ch, np] = await Promise.all([
        gmFetch<GmSessionPlan[]>(`/api/mesa/${campaignId}/session-plans${qs}`),
        gmFetch<GmScene[]>(`/api/mesa/${campaignId}/scenes`),
        gmFetch<GmChapter[]>(`/api/mesa/${campaignId}/chapters`),
        gmFetch<GmNpc[]>(`/api/mesa/${campaignId}/npcs`),
      ]);
      setPlans(pl);
      setScenes(sc);
      setChapters(ch);
      setNpcs(np);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao carregar planos de sessão.");
    } finally {
      setLoading(false);
    }
  }, [campaignId, includeArchived]);

  useEffect(() => {
    let active = true;
    const qs = includeArchived ? "?includeArchived=true" : "";
    Promise.all([
      gmFetch<GmSessionPlan[]>(`/api/mesa/${campaignId}/session-plans${qs}`),
      gmFetch<GmScene[]>(`/api/mesa/${campaignId}/scenes`),
      gmFetch<GmChapter[]>(`/api/mesa/${campaignId}/chapters`),
      gmFetch<GmNpc[]>(`/api/mesa/${campaignId}/npcs`),
    ])
      .then(([pl, sc, ch, np]) => {
        if (!active) return;
        setPlans(pl);
        setScenes(sc);
        setChapters(ch);
        setNpcs(np);
        setError(null);
        if (initialPlanId && lastOpenedPlanIdRef.current !== initialPlanId) {
          const hit = pl.find((p) => p.id === initialPlanId);
          if (hit) {
            lastOpenedPlanIdRef.current = initialPlanId;
            setEditing(hit);
            setTitle(hit.title);
            setScheduledForLabel(hit.scheduledForLabel);
            setChapterId(hit.chapterId ?? "");
            setStatus(hit.status);
            setPreviousSummary(hit.previousSummary);
            setPlayerRecap(hit.playerRecap);
            setStartingPoint(hit.startingPoint);
            setSceneIds([...hit.sceneIds]);
            setObjectivesText(hit.objectives.join("\n"));
            setCluesText(hit.clues.join("\n"));
            setNpcIds([...hit.npcIds]);
            setEncounterIds([...hit.encounterIds]);
            setXpEach(hit.proposedRewards.xpEach);
            setGoldGpEach(hit.proposedRewards.goldGpEach);
            setRewardItemsText(hit.proposedRewards.items.join(", "));
            setRewardNotes(hit.proposedRewards.notes ?? "");
            setChecklist(structuredClone(hit.checklist));
            setGmNotes(hit.gmNotes ?? "");
            setShowForm(true);
          }
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Erro ao carregar planos de sessão.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [campaignId, includeArchived, initialPlanId]);

  function openNew() {
    setEditing(null);
    setTitle("");
    setScheduledForLabel("");
    setChapterId("");
    setStatus("draft");
    setPreviousSummary("");
    setPlayerRecap("");
    setStartingPoint("");
    setSceneIds([]);
    setObjectivesText("");
    setCluesText("");
    setNpcIds([]);
    setEncounterIds([]);
    setXpEach(0);
    setGoldGpEach(0);
    setRewardItemsText("");
    setRewardNotes("");
    setChecklist([]);
    setGmNotes("");
    setShowForm(true);
    setError(null);
    setFeedback(null);
  }

  function openEdit(plan: GmSessionPlan) {
    setEditing(plan);
    setTitle(plan.title);
    setScheduledForLabel(plan.scheduledForLabel);
    setChapterId(plan.chapterId ?? "");
    setStatus(plan.status);
    setPreviousSummary(plan.previousSummary);
    setPlayerRecap(plan.playerRecap);
    setStartingPoint(plan.startingPoint);
    setSceneIds([...plan.sceneIds]);
    setObjectivesText(plan.objectives.join("\n"));
    setCluesText(plan.clues.join("\n"));
    setNpcIds([...plan.npcIds]);
    setEncounterIds([...plan.encounterIds]);
    setXpEach(plan.proposedRewards.xpEach);
    setGoldGpEach(plan.proposedRewards.goldGpEach);
    setRewardItemsText(plan.proposedRewards.items.join(", "));
    setRewardNotes(plan.proposedRewards.notes ?? "");
    setChecklist(structuredClone(plan.checklist));
    setGmNotes(plan.gmNotes ?? "");
    setShowForm(true);
    setError(null);
    setFeedback(null);
  }

  function moveScene(idx: number, dir: -1 | 1) {
    setSceneIds((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item!);
      return copy;
    });
  }

  function addChecklistItem() {
    if (!newCheckText.trim()) return;
    setChecklist((prev) => [
      ...prev,
      { id: `chk-${Date.now().toString(36)}`, text: newCheckText.trim(), done: false },
    ]);
    setNewCheckText("");
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const splitLines = (raw: string) =>
        raw
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean);
      const items = rewardItemsText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

      const payload = {
        title: title.trim(),
        scheduledForLabel: scheduledForLabel.trim(),
        chapterId: chapterId || null,
        status,
        previousSummary,
        playerRecap,
        startingPoint,
        sceneIds,
        objectives: splitLines(objectivesText),
        clues: splitLines(cluesText),
        npcIds,
        encounterIds,
        proposedRewards: {
          xpEach: Math.max(0, Math.round(xpEach)),
          goldGpEach: Math.max(0, Math.round(goldGpEach)),
          items,
          notes: rewardNotes.trim() || undefined,
        },
        checklist,
        gmNotes: gmNotes.trim() || undefined,
        ...(editing ? { expectedRevision: editing.revision } : {}),
      };

      if (editing) {
        await gmFetch(`/api/mesa/${campaignId}/session-plans/${editing.id}`, {
          method: "PATCH",
          json: payload,
        });
        setFeedback("Plano de sessão salvo.");
      } else {
        await gmFetch(`/api/mesa/${campaignId}/session-plans`, {
          method: "POST",
          json: payload,
        });
        setFeedback("Plano de sessão criado (privado do mestre até abrir ao vivo).");
      }
      setShowForm(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar plano de sessão.");
    } finally {
      setBusy(false);
    }
  }

  async function handleLaunchPlanLive(plan: GmSessionPlan) {
    setBusy(true);
    setError(null);
    try {
      const firstScene = scenes.find((s) => s.id === plan.sceneIds[0]);
      const res = await gmFetch<{ sessionId: string }>(`/api/mesa/${campaignId}/sessoes`, {
        method: "POST",
        json: {
          title: plan.title,
          sessionPlanId: plan.id,
          ...(firstScene ? { mapRef: firstScene.mapRef } : {}),
        },
      });
      await onSessionsChanged();
      router.push(`/mesa/${campaignId}/sessao/${res.sessionId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao abrir sessão a partir do plano.");
      setBusy(false);
    }
  }

  async function handleToggleArchive(plan: GmSessionPlan) {
    setBusy(true);
    setError(null);
    try {
      if (plan.archivedAt) {
        await gmFetch(`/api/mesa/${campaignId}/session-plans/${plan.id}`, {
          method: "POST",
          json: { action: "restore" },
        });
      } else {
        await gmFetch(`/api/mesa/${campaignId}/session-plans/${plan.id}`, {
          method: "DELETE",
        });
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha na operação.");
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return <p className="text-xs text-[#b9a48a]">Carregando planos de sessão...</p>;
  }

  return (
    <div className="space-y-5 text-xs">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[#f0c36a]">Preparar Sessões</h2>
          <p className="text-[#b9a48a]">
            Planeje sessões futuras sem notificar nem iniciar a mesa. Na hora do jogo, você pode
            abrir a sessão a partir do plano, pular cenas, improvisar e voltar livremente.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-[#b9a48a]">
            <input
              type="checkbox"
              checked={includeArchived}
              onChange={(e) => setIncludeArchived(e.target.checked)}
              className="accent-[#c45c26]"
            />
            Arquivados
          </label>
          <button
            type="button"
            onClick={() => onJumpToSection("scenes")}
            className="rounded-lg border border-[#3a2a1c] px-3 py-1.5 text-[#b9a48a] hover:border-[#d4a054] hover:text-[#f0c36a]"
          >
            Gerenciar Cenas ({scenes.length})
          </button>
          <button
            type="button"
            onClick={() => onJumpToSection("encounters")}
            className="rounded-lg border border-[#3a2a1c] px-3 py-1.5 text-[#b9a48a] hover:border-[#d4a054] hover:text-[#f0c36a]"
          >
            Ensaiar Encontros
          </button>
          <button
            type="button"
            onClick={openNew}
            className="rounded-lg bg-[#c45c26] px-3.5 py-2 font-semibold text-white hover:bg-[#d9692f]"
          >
            + Nova sessão planejada
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-700/60 bg-red-950/40 px-4 py-2.5 text-red-200">
          {error}
        </div>
      )}
      {feedback && (
        <div className="rounded-xl border border-emerald-700/60 bg-emerald-950/40 px-4 py-2.5 text-emerald-200">
          {feedback}
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleSave}
          className="space-y-4 rounded-2xl border border-[#d4a054]/50 bg-[#221812] p-5"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#f0c36a]">
              {editing ? `Editar plano · ${editing.title}` : "Novo plano de sessão"}
            </h3>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="text-[#8f7b65] hover:text-white"
            >
              ✕
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-4">
            <label className="flex flex-col gap-1 text-[#b9a48a] sm:col-span-2">
              Título da sessão planejada *
              <input
                required
                minLength={2}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex.: Sessão 08 · Infiltração no Santuário"
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-[#f3e6d0]"
              />
            </label>
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Data prevista (opcional)
              <input
                value={scheduledForLabel}
                onChange={(e) => setScheduledForLabel(e.target.value)}
                placeholder="Ex.: Após 10/01/2027"
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-[#f3e6d0]"
              />
            </label>
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Estado do plano
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as GmSessionPlanStatus)}
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-[#f3e6d0]"
              >
                <option value="draft">Rascunho</option>
                <option value="ready">Pronta para mesa</option>
                <option value="closed">Encerrada</option>
                <option value="cancelled">Cancelada</option>
              </select>
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Capítulo associado
              <select
                value={chapterId}
                onChange={(e) => setChapterId(e.target.value)}
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-[#f3e6d0]"
              >
                <option value="">Nenhum</option>
                {chapters.map((c) => (
                  <option key={c.id} value={c.id}>
                    Cap. {c.chapterNumber} · {c.title}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Ponto inicial (onde abrimos a sessão)
              <input
                value={startingPoint}
                onChange={(e) => setStartingPoint(e.target.value)}
                placeholder="Ex.: Acampados a 200m do portal quebrado..."
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-[#f3e6d0]"
              />
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Recapitulação para ler aos jogadores
              <textarea
                rows={3}
                value={playerRecap}
                onChange={(e) => setPlayerRecap(e.target.value)}
                placeholder="No episódio anterior..."
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-[#f3e6d0]"
              />
            </label>
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Resumo anterior / Contexto interno
              <textarea
                rows={3}
                value={previousSummary}
                onChange={(e) => setPreviousSummary(e.target.value)}
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-[#f3e6d0]"
              />
            </label>
          </div>

          {/* Cenas ordenáveis (flexíveis) */}
          <div className="space-y-2 rounded-xl border border-[#3a2a1c] bg-[#18110d] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold text-[#d4a054]">
                Roteiro de cenas (ordenável e pulável na mesa · {sceneIds.length})
              </p>
              {scenes.length === 0 && (
                <button
                  type="button"
                  onClick={() => onJumpToSection("scenes")}
                  className="text-[#f0c36a] underline"
                >
                  Criar cenas primeiro →
                </button>
              )}
            </div>

            {sceneIds.length > 0 && (
              <div className="space-y-1.5">
                {sceneIds.map((id, idx) => {
                  const sc = scenes.find((s) => s.id === id);
                  return (
                    <div
                      key={`${id}-${idx}`}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5"
                    >
                      <span className="text-[#f3e6d0]">
                        <strong>{idx + 1}.</strong> {sc?.title ?? id}
                      </span>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveScene(idx, -1)}
                          className="rounded border border-[#3a2a1c] px-1.5 py-0.5 text-[#b9a48a] disabled:opacity-30"
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          disabled={idx === sceneIds.length - 1}
                          onClick={() => moveScene(idx, 1)}
                          className="rounded border border-[#3a2a1c] px-1.5 py-0.5 text-[#b9a48a] disabled:opacity-30"
                        >
                          ↓
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setSceneIds((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="rounded px-1.5 py-0.5 text-red-300"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {scenes.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {scenes
                  .filter((s) => !sceneIds.includes(s.id))
                  .map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setSceneIds((prev) => [...prev, s.id])}
                      className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-[11px] text-[#b9a48a] hover:border-[#d4a054] hover:text-[#f0c36a]"
                    >
                      + {s.title}
                    </button>
                  ))}
              </div>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Objetivos possíveis (1 por linha)
              <textarea
                rows={3}
                value={objectivesText}
                onChange={(e) => setObjectivesText(e.target.value)}
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-[#f3e6d0]"
              />
            </label>
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Pistas / segredos a semear (1 por linha)
              <textarea
                rows={3}
                value={cluesText}
                onChange={(e) => setCluesText(e.target.value)}
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-[#f3e6d0]"
              />
            </label>
          </div>

          {/* NPCs e Encontros */}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <span className="text-[#b9a48a]">NPCs chave:</span>
              <div className="flex flex-wrap gap-1.5">
                {npcs.map((n) => {
                  const active = npcIds.includes(n.id);
                  return (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() =>
                        setNpcIds((prev) =>
                          active ? prev.filter((id) => id !== n.id) : [...prev, n.id],
                        )
                      }
                      className={`rounded border px-2 py-0.5 text-[11px] ${
                        active
                          ? "border-[#d4a054] bg-[#3a2a1c] text-[#f0c36a]"
                          : "border-[#3a2a1c] bg-[#140f0c] text-[#8f7b65]"
                      }`}
                    >
                      {active ? "✓ " : "+ "}
                      {n.name}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="space-y-1.5">
              <span className="text-[#b9a48a]">Encontros previstos:</span>
              <div className="flex flex-wrap gap-1.5">
                {encounters.map((enc) => {
                  const active = encounterIds.includes(enc.id);
                  return (
                    <button
                      key={enc.id}
                      type="button"
                      onClick={() =>
                        setEncounterIds((prev) =>
                          active ? prev.filter((id) => id !== enc.id) : [...prev, enc.id],
                        )
                      }
                      className={`rounded border px-2 py-0.5 text-[11px] ${
                        active
                          ? "border-[#d4a054] bg-[#3a2a1c] text-[#f0c36a]"
                          : "border-[#3a2a1c] bg-[#140f0c] text-[#8f7b65]"
                      }`}
                    >
                      {active ? "✓ " : "+ "}
                      {enc.title}
                      {enc.latestRevisionNumber > 0 ? ` (v${enc.latestRevisionNumber})` : ""}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Recompensas propostas */}
          <div className="grid gap-3 rounded-xl border border-[#3a2a1c] bg-[#18110d] p-3 sm:grid-cols-4">
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              XP proposto / herói
              <input
                type="number"
                min={0}
                value={xpEach}
                onChange={(e) => setXpEach(Number(e.target.value) || 0)}
                className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-[#f3e6d0]"
              />
            </label>
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Ouro proposto (PO) / herói
              <input
                type="number"
                min={0}
                value={goldGpEach}
                onChange={(e) => setGoldGpEach(Number(e.target.value) || 0)}
                className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-[#f3e6d0]"
              />
            </label>
            <label className="flex flex-col gap-1 text-[#b9a48a] sm:col-span-2">
              Tesouros / itens (separados por vírgula)
              <input
                value={rewardItemsText}
                onChange={(e) => setRewardItemsText(e.target.value)}
                placeholder="Ex.: Chave de Cinza, Poção de Curar Ferimentos Moderados"
                className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-[#f3e6d0]"
              />
            </label>
          </div>

          {/* Checklist */}
          <div className="space-y-2 rounded-xl border border-[#3a2a1c] bg-[#18110d] p-3">
            <p className="font-semibold text-[#d4a054]">Checklist de preparo</p>
            {checklist.map((item) => (
              <label key={item.id} className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-[#e6d7be]">
                  <input
                    type="checkbox"
                    checked={item.done}
                    onChange={(e) =>
                      setChecklist((prev) =>
                        prev.map((c) =>
                          c.id === item.id ? { ...c, done: e.target.checked } : c,
                        ),
                      )
                    }
                    className="accent-[#c45c26]"
                  />
                  <span className={item.done ? "line-through opacity-60" : ""}>{item.text}</span>
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setChecklist((prev) => prev.filter((c) => c.id !== item.id))
                  }
                  className="text-red-300"
                >
                  ✕
                </button>
              </label>
            ))}
            <div className="flex gap-1.5">
              <input
                value={newCheckText}
                onChange={(e) => setNewCheckText(e.target.value)}
                placeholder="Ex.: Conferir mapa do santuário e tokens dos guardas..."
                className="min-w-0 flex-1 rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-[#f3e6d0]"
              />
              <button
                type="button"
                onClick={addChecklistItem}
                className="rounded bg-[#3a2a1c] px-3 py-1 text-[#f0c36a]"
              >
                + Item
              </button>
            </div>
          </div>

          <label className="flex flex-col gap-1 text-[#b9a48a]">
            Notas privadas do mestre
            <textarea
              rows={2}
              value={gmNotes}
              onChange={(e) => setGmNotes(e.target.value)}
              className="rounded-lg border border-purple-900/50 bg-[#140f0c] px-3 py-1.5 text-[#f3e6d0]"
            />
          </label>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-lg border border-[#3a2a1c] px-3 py-1.5 text-[#b9a48a]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-[#c45c26] px-4 py-1.5 font-semibold text-white hover:bg-[#d9692f] disabled:opacity-50"
            >
              {busy ? "Salvando..." : "Salvar plano"}
            </button>
          </div>
        </form>
      )}

      {/* Lista de sessões planejadas */}
      {plans.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#3a2a1c] bg-[#1b130f] p-6 text-center text-[#8f7b65]">
          Nenhum plano de sessão criado ainda. Crie um plano para a próxima data (ex.: após
          10/01/2027) com recap, cenas ordenáveis e encontros — ou abra uma sessão de improviso na
          aba Sessões & Grupo.
        </div>
      ) : (
        <div className="space-y-3">
          {plans.map((plan) => {
            const chapter = chapters.find((c) => c.id === plan.chapterId);
            const doneCount = plan.checklist.filter((c) => c.done).length;
            return (
              <article
                key={plan.id}
                className={`space-y-2.5 rounded-2xl border p-4 ${
                  plan.archivedAt
                    ? "border-stone-800 bg-[#16100c]/60 opacity-70"
                    : "border-[#3a2a1c] bg-[#221812]"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold text-[#f3e6d0]">{plan.title}</h3>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${PLAN_STATUS_STYLE[plan.status]}`}
                      >
                        {PLAN_STATUS_LABELS[plan.status]}
                      </span>
                      {plan.scheduledForLabel && (
                        <span className="rounded-full bg-[#3a2a1c] px-2 py-0.5 text-[10px] text-[#f0c36a]">
                          {plan.scheduledForLabel}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#8f7b65]">
                      {chapter ? `Cap. ${chapter.chapterNumber}: ${chapter.title} · ` : ""}
                      {plan.sceneIds.length} cena(s) · {plan.encounterIds.length} encontro(s) ·{" "}
                      {plan.npcIds.length} NPC(s)
                      {plan.checklist.length > 0
                        ? ` · Checklist ${doneCount}/${plan.checklist.length}`
                        : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    {plan.linkedSessionId ? (
                      <Link
                        href={`/mesa/${campaignId}/sessao/${plan.linkedSessionId}`}
                        className="rounded-lg bg-[#c45c26] px-3 py-1 font-semibold text-white hover:bg-[#d9692f]"
                      >
                        Ir para sessão ao vivo →
                      </Link>
                    ) : (
                      !plan.archivedAt &&
                      plan.status !== "cancelled" && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleLaunchPlanLive(plan)}
                          className="rounded-lg bg-[#c45c26] px-3 py-1 font-semibold text-white hover:bg-[#d9692f] disabled:opacity-50"
                        >
                          Abrir sessão ao vivo
                        </button>
                      )
                    )}
                    <button
                      type="button"
                      onClick={() => openEdit(plan)}
                      className="rounded border border-[#3a2a1c] px-2 py-1 text-[#b9a48a] hover:text-[#f3e6d0]"
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleToggleArchive(plan)}
                      className="rounded border border-[#3a2a1c] px-2 py-1 text-[#b9a48a] hover:text-red-300"
                    >
                      {plan.archivedAt ? "Restaurar" : "Arquivar"}
                    </button>
                  </div>
                </div>

                {plan.startingPoint && (
                  <p className="text-[#d6c3a9]">
                    <strong className="text-[#b9a48a]">Ponto inicial:</strong> {plan.startingPoint}
                  </p>
                )}
                {plan.sceneIds.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 text-[10px]">
                    {plan.sceneIds.map((sid, i) => {
                      const sc = scenes.find((s) => s.id === sid);
                      return (
                        <span
                          key={`${sid}-${i}`}
                          className="rounded border border-[#3a2a1c] bg-[#16100c] px-2 py-0.5 text-[#d6c3a9]"
                        >
                          {i + 1}. {sc?.title ?? "Cena"}
                        </span>
                      );
                    })}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
