"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  GmChapter,
  GmChapterBranch,
  GmChapterStatus,
  GmContentVisibility,
  GmNarrativeHook,
} from "@/lib/game/gm-campaign/organizer";
import { gmFetch } from "./client-api";

interface ChapterOrganizerProps {
  campaignId: string;
  isGm: boolean;
  encounters: Array<{ id: string; title: string }>;
  initialChapterId?: string;
  onOverviewChanged: () => Promise<void>;
}

const STATUS_LABEL: Record<GmChapterStatus, string> = {
  not_started: "Não começado",
  in_progress: "Em andamento",
  completed: "Concluído",
};

const STATUS_STYLE: Record<GmChapterStatus, string> = {
  not_started: "border-stone-700 bg-stone-900/70 text-stone-300",
  in_progress: "border-amber-600/60 bg-amber-950/40 text-amber-200",
  completed: "border-emerald-700/60 bg-emerald-950/40 text-emerald-200",
};

export function ChapterOrganizer({
  campaignId,
  isGm,
  encounters,
  initialChapterId,
  onOverviewChanged,
}: ChapterOrganizerProps) {
  const lastOpenedChapterIdRef = useRef<string | null>(null);
  const [chapters, setChapters] = useState<GmChapter[]>([]);
  const [loading, setLoading] = useState(true);
  const [includeArchived, setIncludeArchived] = useState(false);
  const [statusFilter, setStatusFilter] = useState<"all" | GmChapterStatus>("all");

  // Editor state
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<GmChapter | null>(null);
  const [chapterNumber, setChapterNumber] = useState(1);
  const [title, setTitle] = useState("");
  const [status, setStatus] = useState<GmChapterStatus>("not_started");
  const [visibility, setVisibility] = useState<GmContentVisibility>("gm-secret");
  const [approxDateLabel, setApproxDateLabel] = useState("");
  const [objective, setObjective] = useState("");
  const [publicNotes, setPublicNotes] = useState("");
  const [privateNotes, setPrivateNotes] = useState("");
  const [recap, setRecap] = useState("");
  const [completedObjectivesText, setCompletedObjectivesText] = useState("");
  const [branchesText, setBranchesText] = useState("");
  const [hooksText, setHooksText] = useState("");
  const [endingNote, setEndingNote] = useState("");
  const [linkedEncounterIds, setLinkedEncounterIds] = useState<string[]>([]);
  const [markAsCurrent, setMarkAsCurrent] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const qs = includeArchived ? "?includeArchived=true" : "";
      const list = await gmFetch<GmChapter[]>(`/api/mesa/${campaignId}/chapters${qs}`);
      setChapters(list);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao carregar capítulos.");
    } finally {
      setLoading(false);
    }
  }, [campaignId, includeArchived]);

  useEffect(() => {
    let active = true;
    const qs = includeArchived ? "?includeArchived=true" : "";
    gmFetch<GmChapter[]>(`/api/mesa/${campaignId}/chapters${qs}`)
      .then((list) => {
        if (!active) return;
        setChapters(list);
        setError(null);
        if (
          isGm &&
          initialChapterId &&
          lastOpenedChapterIdRef.current !== initialChapterId
        ) {
          const hit = list.find((ch) => ch.id === initialChapterId);
          if (hit) {
            lastOpenedChapterIdRef.current = initialChapterId;
            setEditing(hit);
            setChapterNumber(hit.chapterNumber);
            setTitle(hit.title);
            setStatus(hit.status);
            setVisibility(hit.visibility);
            setApproxDateLabel(hit.approxDateLabel);
            setObjective(hit.objective);
            setPublicNotes(hit.publicNotes);
            setPrivateNotes(hit.privateNotes ?? "");
            setRecap(hit.recap);
            setCompletedObjectivesText(hit.completedObjectives.join("\n"));
            setBranchesText(
              hit.branches
                .map((b) => [b.label, b.condition, b.notes].filter(Boolean).join(" | "))
                .join("\n"),
            );
            setHooksText(hit.hooks.map((h) => h.text).join("\n"));
            setEndingNote(hit.endingNote ?? "");
            setLinkedEncounterIds(hit.linkedEncounterIds);
            setMarkAsCurrent(hit.isCurrent);
            setShowForm(true);
          }
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Falha ao carregar capítulos.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [campaignId, includeArchived, initialChapterId, isGm]);

  function openNew() {
    const nextNum =
      chapters.filter((c) => !c.archivedAt).reduce((m, c) => Math.max(m, c.chapterNumber), 0) + 1;
    setEditing(null);
    setChapterNumber(nextNum);
    setTitle("");
    setStatus("not_started");
    setVisibility("gm-secret");
    setApproxDateLabel("");
    setObjective("");
    setPublicNotes("");
    setPrivateNotes("");
    setRecap("");
    setCompletedObjectivesText("");
    setBranchesText("");
    setHooksText("");
    setEndingNote("");
    setLinkedEncounterIds([]);
    setMarkAsCurrent(false);
    setShowForm(true);
    setError(null);
    setFeedback(null);
  }

  function openEdit(ch: GmChapter) {
    setEditing(ch);
    setChapterNumber(ch.chapterNumber);
    setTitle(ch.title);
    setStatus(ch.status);
    setVisibility(ch.visibility);
    setApproxDateLabel(ch.approxDateLabel);
    setObjective(ch.objective);
    setPublicNotes(ch.publicNotes);
    setPrivateNotes(ch.privateNotes ?? "");
    setRecap(ch.recap);
    setCompletedObjectivesText(ch.completedObjectives.join("\n"));
    setBranchesText(
      ch.branches
        .map((b) => [b.label, b.condition, b.notes].filter(Boolean).join(" | "))
        .join("\n"),
    );
    setHooksText(ch.hooks.map((h) => h.text).join("\n"));
    setEndingNote(ch.endingNote ?? "");
    setLinkedEncounterIds(ch.linkedEncounterIds);
    setMarkAsCurrent(ch.isCurrent);
    setShowForm(true);
    setError(null);
    setFeedback(null);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    setError(null);
    setFeedback(null);

    const completedObjectives = completedObjectivesText
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);

    const branches: GmChapterBranch[] = branchesText
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean)
      .map((line, idx) => {
        const [label, condition, notes] = line.split("|").map((p) => p.trim());
        return {
          id: `br-${idx + 1}`,
          label: label || line,
          ...(condition ? { condition } : {}),
          ...(notes ? { notes } : {}),
        };
      });

    const hooks: GmNarrativeHook[] = hooksText
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean)
      .map((text, idx) => ({
        id: `ch-hook-${idx + 1}`,
        text,
        resolved: false,
        visibility: visibility,
      }));

    try {
      const payload = {
        chapterNumber,
        title: title.trim(),
        status,
        visibility,
        approxDateLabel: approxDateLabel.trim(),
        objective: objective.trim(),
        publicNotes,
        privateNotes: privateNotes.trim() || undefined,
        recap,
        completedObjectives,
        branches,
        hooks,
        linkedEncounterIds,
        endingNote: endingNote.trim() || undefined,
        markAsCurrent,
        ...(editing ? { expectedRevision: editing.revision } : {}),
      };

      if (editing) {
        await gmFetch(`/api/mesa/${campaignId}/chapters/${editing.id}`, {
          method: "PATCH",
          json: payload,
        });
        setFeedback("Capítulo atualizado.");
      } else {
        await gmFetch(`/api/mesa/${campaignId}/chapters`, {
          method: "POST",
          json: payload,
        });
        setFeedback("Capítulo criado.");
      }
      setShowForm(false);
      setEditing(null);
      await Promise.all([load(), onOverviewChanged()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar capítulo.");
    } finally {
      setBusy(false);
    }
  }

  async function handleQuickStatus(ch: GmChapter, nextStatus: GmChapterStatus) {
    setBusy(true);
    setError(null);
    try {
      await gmFetch(`/api/mesa/${campaignId}/chapters/${ch.id}`, {
        method: "PATCH",
        json: { status: nextStatus, expectedRevision: ch.revision },
      });
      await Promise.all([load(), onOverviewChanged()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao mudar status.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSetCurrent(ch: GmChapter) {
    setBusy(true);
    setError(null);
    try {
      await gmFetch(`/api/mesa/${campaignId}/chapters/${ch.id}`, {
        method: "POST",
        json: { action: "set_current" },
      });
      await Promise.all([load(), onOverviewChanged()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao definir capítulo atual.");
    } finally {
      setBusy(false);
    }
  }

  async function handleArchiveOrRestore(ch: GmChapter) {
    setBusy(true);
    setError(null);
    try {
      if (ch.archivedAt) {
        await gmFetch(`/api/mesa/${campaignId}/chapters/${ch.id}`, {
          method: "POST",
          json: { action: "restore" },
        });
      } else {
        await gmFetch(`/api/mesa/${campaignId}/chapters/${ch.id}`, {
          method: "DELETE",
        });
      }
      await Promise.all([load(), onOverviewChanged()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao atualizar capítulo.");
    } finally {
      setBusy(false);
    }
  }

  const filtered = chapters.filter((ch) =>
    statusFilter === "all" ? true : ch.status === statusFilter,
  );

  if (loading) {
    return <p className="text-xs text-[#b9a48a]">Carregando capítulos...</p>;
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[#f0c36a]">História e Capítulos</h2>
          <p className="text-xs text-[#8f7b65]">
            Estrutura não linear: registre arcos concluídos, o capítulo atual, alternativas e ganchos
            sem forçar roteiro fixo.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as "all" | GmChapterStatus)}
            className="rounded-lg border border-[#3a2a1c] bg-[#16100c] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
          >
            <option value="all">Todos os status</option>
            <option value="not_started">Não começados</option>
            <option value="in_progress">Em andamento</option>
            <option value="completed">Concluídos</option>
          </select>
          {isGm && (
            <>
              <label className="flex items-center gap-1.5 text-xs text-[#b9a48a]">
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
                onClick={openNew}
                className="rounded-lg bg-[#c45c26] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#d9692f]"
              >
                + Novo capítulo
              </button>
            </>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-700/60 bg-red-950/40 px-4 py-2.5 text-xs text-red-200">
          {error}
        </div>
      )}
      {feedback && (
        <div className="rounded-xl border border-emerald-700/60 bg-emerald-950/40 px-4 py-2.5 text-xs text-emerald-200">
          {feedback}
        </div>
      )}

      {isGm && showForm && (
        <form
          onSubmit={handleSave}
          className="space-y-4 rounded-2xl border border-[#d4a054]/50 bg-[#221812] p-5 text-xs"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#f0c36a]">
              {editing ? `Editar Capítulo ${editing.chapterNumber}` : "Novo Capítulo"}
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
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Número
              <input
                type="number"
                min={0}
                max={999}
                value={chapterNumber}
                onChange={(e) => setChapterNumber(Math.max(0, Number(e.target.value) || 0))}
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-[#f3e6d0]"
              />
            </label>
            <label className="flex flex-col gap-1 text-[#b9a48a] sm:col-span-3">
              Título do capítulo *
              <input
                required
                minLength={2}
                maxLength={100}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex.: As Cinzas do Santuário"
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-1.5 text-[#f3e6d0]"
              />
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Status
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as GmChapterStatus)}
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-[#f3e6d0]"
              >
                <option value="not_started">Não começado</option>
                <option value="in_progress">Em andamento</option>
                <option value="completed">Concluído</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Visibilidade para jogadores
              <select
                value={visibility}
                onChange={(e) => setVisibility(e.target.value as GmContentVisibility)}
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-[#f3e6d0]"
              >
                <option value="gm-secret">Oculto (Só Mestre)</option>
                <option value="public">Visível para o grupo</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Datas aproximadas / Sessões
              <input
                value={approxDateLabel}
                onChange={(e) => setApproxDateLabel(e.target.value)}
                placeholder="Ex.: Sessões 1–3 · Out/2026"
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-[#f3e6d0]"
              />
            </label>
          </div>

          <label className="flex flex-col gap-1 text-[#b9a48a]">
            Objetivo central
            <input
              value={objective}
              onChange={(e) => setObjective(e.target.value)}
              placeholder="O que está em jogo neste arco?"
              className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-1.5 text-[#f3e6d0]"
            />
          </label>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Recap dos fatos ocorridos (público quando visível)
              <textarea
                rows={4}
                value={recap}
                onChange={(e) => setRecap(e.target.value)}
                placeholder="Resumo do que realmente aconteceu na mesa..."
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-[#f3e6d0]"
              />
            </label>
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Notas secretas do mestre (nunca enviadas aos jogadores)
              <textarea
                rows={4}
                value={privateNotes}
                onChange={(e) => setPrivateNotes(e.target.value)}
                placeholder="Motivações ocultas, segredos, reviravoltas..."
                className="rounded-lg border border-purple-900/50 bg-[#140f0c] px-3 py-2 text-[#f3e6d0]"
              />
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Notas públicas
              <textarea
                rows={2}
                value={publicNotes}
                onChange={(e) => setPublicNotes(e.target.value)}
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-1.5 text-[#f3e6d0]"
              />
            </label>
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Objetivos concluídos (1 por linha)
              <textarea
                rows={2}
                value={completedObjectivesText}
                onChange={(e) => setCompletedObjectivesText(e.target.value)}
                placeholder="Resgatar a relíquia&#10;Desmascarar o emissário"
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-1.5 text-[#f3e6d0]"
              />
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Alternativas / Ramificações (só GM — formato: Rótulo | Condição | Nota)
              <textarea
                rows={2}
                value={branchesText}
                onChange={(e) => setBranchesText(e.target.value)}
                placeholder="Negociar com a guilda | Se pouparem o mensageiro | Abre atalho pelas docas"
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-1.5 text-[#f3e6d0]"
              />
            </label>
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Ganchos narrativos (1 por linha)
              <textarea
                rows={2}
                value={hooksText}
                onChange={(e) => setHooksText(e.target.value)}
                placeholder="Carta selada com o símbolo do Primeiro Deus"
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-1.5 text-[#f3e6d0]"
              />
            </label>
          </div>

          <label className="flex flex-col gap-1 text-[#b9a48a]">
            Final de capítulo explícito (opcional)
            <input
              value={endingNote}
              onChange={(e) => setEndingNote(e.target.value)}
              placeholder="Ex.: O templo desabou e o grupo partiu para o norte."
              className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-1.5 text-[#f3e6d0]"
            />
          </label>

          {encounters.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[#b9a48a]">Encontros vinculados a este capítulo (opcional)</p>
              <div className="flex flex-wrap gap-2">
                {encounters.map((enc) => {
                  const checked = linkedEncounterIds.includes(enc.id);
                  return (
                    <label
                      key={enc.id}
                      className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 ${
                        checked
                          ? "border-[#d4a054] bg-[#2e2012] text-[#f0c36a]"
                          : "border-[#3a2a1c] bg-[#140f0c] text-[#b9a48a]"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setLinkedEncounterIds((prev) =>
                            checked ? prev.filter((id) => id !== enc.id) : [...prev, enc.id],
                          )
                        }
                        className="accent-[#c45c26]"
                      />
                      {enc.title}
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#3a2a1c] pt-3">
            <label className="flex items-center gap-2 text-[#e6d7be]">
              <input
                type="checkbox"
                checked={markAsCurrent}
                onChange={(e) => setMarkAsCurrent(e.target.checked)}
                className="accent-[#c45c26]"
              />
              Marcar como capítulo atual da campanha
            </label>
            <div className="flex gap-2">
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
                {busy ? "Salvando..." : editing ? "Salvar alterações" : "Criar capítulo"}
              </button>
            </div>
          </div>
        </form>
      )}

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#3a2a1c] bg-[#1b130f] p-6 text-center text-xs text-[#b9a48a]">
          Nenhum capítulo neste filtro.{" "}
          {isGm && "Clique em + Novo capítulo ou importe seu histórico na aba Diário e arquivos."}
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((ch) => (
            <article
              key={ch.id}
              className={`space-y-3 rounded-2xl border p-4 ${
                ch.archivedAt
                  ? "border-stone-800 bg-[#16100c]/60 opacity-70"
                  : ch.isCurrent
                    ? "border-[#d4a054] bg-[#251a12]"
                    : "border-[#3a2a1c] bg-[#221812]"
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-[#d4a054]">
                      Cap. {ch.chapterNumber}
                    </span>
                    <h3 className="text-base font-semibold text-[#f3e6d0]">{ch.title}</h3>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${STATUS_STYLE[ch.status]}`}
                    >
                      {STATUS_LABEL[ch.status]}
                    </span>
                    {ch.isCurrent && (
                      <span className="rounded-full bg-[#c45c26] px-2 py-0.5 text-[10px] font-semibold text-white">
                        Atual
                      </span>
                    )}
                    {isGm && ch.visibility === "gm-secret" && (
                      <span className="rounded-full bg-purple-950/70 px-2 py-0.5 text-[10px] text-purple-200">
                        Só GM
                      </span>
                    )}
                    {ch.archivedAt && (
                      <span className="rounded-full bg-stone-800 px-2 py-0.5 text-[10px] text-stone-300">
                        Arquivado
                      </span>
                    )}
                  </div>
                  {ch.approxDateLabel && (
                    <p className="text-[11px] text-[#8f7b65]">{ch.approxDateLabel}</p>
                  )}
                </div>

                {isGm && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    {!ch.archivedAt && !ch.isCurrent && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleSetCurrent(ch)}
                        className="rounded border border-[#d4a054]/50 px-2 py-1 text-[#f0c36a] hover:bg-[#d4a054]/10"
                      >
                        Marcar atual
                      </button>
                    )}
                    {!ch.archivedAt && (
                      <select
                        value={ch.status}
                        disabled={busy}
                        onChange={(e) =>
                          void handleQuickStatus(ch, e.target.value as GmChapterStatus)
                        }
                        className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-[11px] text-[#e6d7be]"
                      >
                        <option value="not_started">Não começado</option>
                        <option value="in_progress">Em andamento</option>
                        <option value="completed">Concluído</option>
                      </select>
                    )}
                    <button
                      type="button"
                      onClick={() => openEdit(ch)}
                      className="rounded border border-[#3a2a1c] px-2 py-1 text-[#b9a48a] hover:text-[#f3e6d0]"
                    >
                      Editar
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleArchiveOrRestore(ch)}
                      className="rounded border border-[#3a2a1c] px-2 py-1 text-[#b9a48a] hover:text-red-300"
                    >
                      {ch.archivedAt ? "Restaurar" : "Arquivar"}
                    </button>
                  </div>
                )}
              </div>

              {ch.objective && (
                <p className="text-xs text-[#e6d7be]">
                  <strong className="text-[#d4a054]">Objetivo:</strong> {ch.objective}
                </p>
              )}
              {ch.recap && (
                <p className="whitespace-pre-line text-xs leading-relaxed text-[#d6c3a9]">
                  {ch.recap}
                </p>
              )}
              {ch.completedObjectives.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {ch.completedObjectives.map((obj, idx) => (
                    <span
                      key={idx}
                      className="rounded-lg border border-emerald-800/50 bg-emerald-950/30 px-2 py-0.5 text-[11px] text-emerald-200"
                    >
                      ✓ {obj}
                    </span>
                  ))}
                </div>
              )}
              {isGm && ch.branches.length > 0 && (
                <div className="space-y-1 rounded-xl border border-[#3a2a1c] bg-[#18110d] p-2.5 text-[11px]">
                  <p className="font-semibold text-[#d4a054]">Alternativas / Ramificações (GM)</p>
                  {ch.branches.map((b) => (
                    <p key={b.id} className="text-[#b9a48a]">
                      • <strong className="text-[#f3e6d0]">{b.label}</strong>
                      {b.condition ? ` (${b.condition})` : ""}
                      {b.notes ? ` — ${b.notes}` : ""}
                    </p>
                  ))}
                </div>
              )}
              {ch.hooks.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {ch.hooks.map((h) => (
                    <span
                      key={h.id}
                      className="rounded-lg border border-[#d4a054]/30 bg-[#1a120e] px-2 py-0.5 text-[11px] text-[#f0c36a]"
                    >
                      Gancho: {h.text}
                    </span>
                  ))}
                </div>
              )}
              {ch.endingNote && (
                <p className="text-[11px] text-[#b9a48a]">
                  <strong>Desfecho:</strong> {ch.endingNote}
                </p>
              )}
              {isGm && ch.privateNotes && (
                <div className="rounded-xl border border-purple-900/50 bg-purple-950/20 p-2.5 text-[11px] text-purple-200">
                  <strong>[Notas secretas GM]</strong> {ch.privateNotes}
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
