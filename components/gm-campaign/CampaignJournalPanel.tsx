"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  ImportPreviewResult,
  ImportResolution,
} from "@/lib/game/gm-campaign/import";
import type {
  GmCampaignEntry,
  GmContentVisibility,
  GmEntryKind,
} from "@/lib/game/gm-campaign/organizer";
import { gmFetch, newIdempotencyKey } from "./client-api";

interface GmAssetItem {
  id: string;
  campaignId: string;
  kind: "map-background" | "world-map" | "document" | "handout-image" | "npc-portrait";
  visibility: GmContentVisibility;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  url: string;
  extractedText: string | null;
  linkedMapId: string | null;
  linkedEntryId: string | null;
  archivedAt: string | null;
  createdAt: string;
}

interface CampaignJournalPanelProps {
  campaignId: string;
  isGm: boolean;
  initialSubView?: "entries" | "attachments" | "import";
  initialEntryId?: string;
  onOverviewChanged: () => Promise<void>;
}

const KIND_LABELS: Record<GmEntryKind, string> = {
  past_session: "Sessão passada",
  prologue: "Prólogo",
  recap: "Recap",
  lore: "Lore / Mundo",
  handout: "Documento / Handout",
  imported_note: "Nota importada",
};

const DUP_BADGE: Record<string, string> = {
  new: "border-emerald-700/50 bg-emerald-950/40 text-emerald-200",
  possible_duplicate: "border-amber-600/60 bg-amber-950/40 text-amber-200",
  exact_duplicate: "border-red-700/60 bg-red-950/40 text-red-200",
};

export function CampaignJournalPanel({
  campaignId,
  isGm,
  initialSubView = "entries",
  initialEntryId,
  onOverviewChanged,
}: CampaignJournalPanelProps) {
  const lastOpenedEntryIdRef = useRef<string | null>(null);
  const [subView, setSubView] = useState<"entries" | "attachments" | "import">(
    !isGm && initialSubView === "import" ? "entries" : initialSubView,
  );
  const [entries, setEntries] = useState<GmCampaignEntry[]>([]);
  const [assets, setAssets] = useState<GmAssetItem[]>([]);
  const [r2Configured, setR2Configured] = useState(true);
  const [loading, setLoading] = useState(true);
  const [includeArchived, setIncludeArchived] = useState(false);
  const [kindFilter, setKindFilter] = useState<"all" | GmEntryKind>("all");

  // Upload de anexo R2
  const [uploadKind, setUploadKind] = useState<"document" | "handout-image">("document");
  const [uploadVisibility, setUploadVisibility] = useState<GmContentVisibility>("gm-secret");
  const [uploadingAsset, setUploadingAsset] = useState(false);
  const [expandedAssetId, setExpandedAssetId] = useState<string | null>(null);

  // Form registro manual
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<GmCampaignEntry | null>(null);
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<GmEntryKind>("past_session");
  const [approxDateLabel, setApproxDateLabel] = useState("");
  const [visibility, setVisibility] = useState<GmContentVisibility>("gm-secret");
  const [body, setBody] = useState("");
  const [privateNotes, setPrivateNotes] = useState("");

  // Importador manual (sem IA!)
  const [importFormat, setImportFormat] = useState<"markdown" | "text" | "json">("markdown");
  const [importRawText, setImportRawText] = useState("");
  const [importFilename, setImportFilename] = useState("");
  const [importDefaultVis, setImportDefaultVis] = useState<GmContentVisibility>("gm-secret");
  const [preview, setPreview] = useState<ImportPreviewResult | null>(null);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const qs = includeArchived ? "?includeArchived=true" : "";
      const [list, assetsRes] = await Promise.all([
        gmFetch<GmCampaignEntry[]>(`/api/mesa/${campaignId}/entries${qs}`),
        gmFetch<{ r2Configured: boolean; items: GmAssetItem[] }>(
          `/api/mesa/${campaignId}/assets${qs}`,
        ),
      ]);
      setEntries(list);
      setR2Configured(assetsRes.r2Configured);
      setAssets(
        assetsRes.items.filter(
          (a) =>
            a.kind !== "map-background" &&
            a.kind !== "world-map" &&
            a.kind !== "npc-portrait",
        ),
      );
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao carregar diário.");
    } finally {
      setLoading(false);
    }
  }, [campaignId, includeArchived]);

  useEffect(() => {
    let active = true;
    const qs = includeArchived ? "?includeArchived=true" : "";
    Promise.all([
      gmFetch<GmCampaignEntry[]>(`/api/mesa/${campaignId}/entries${qs}`),
      gmFetch<{ r2Configured: boolean; items: GmAssetItem[] }>(
        `/api/mesa/${campaignId}/assets${qs}`,
      ),
    ])
      .then(([list, assetsRes]) => {
        if (!active) return;
        setEntries(list);
        setR2Configured(assetsRes.r2Configured);
        setAssets(
        assetsRes.items.filter(
          (a) =>
            a.kind !== "map-background" &&
            a.kind !== "world-map" &&
            a.kind !== "npc-portrait",
        ),
      );
        setError(null);
        if (isGm && initialEntryId && lastOpenedEntryIdRef.current !== initialEntryId) {
          const hit = list.find((item) => item.id === initialEntryId);
          if (hit) {
            lastOpenedEntryIdRef.current = initialEntryId;
            setSubView("entries");
            setEditing(hit);
            setTitle(hit.title);
            setKind(hit.kind);
            setApproxDateLabel(hit.approxDateLabel);
            setVisibility(hit.visibility);
            setBody(hit.body);
            setPrivateNotes(hit.privateNotes ?? "");
            setShowForm(true);
          }
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Falha ao carregar diário.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [campaignId, includeArchived, initialEntryId, isGm]);

  function openNewEntry() {
    setEditing(null);
    setTitle("");
    setKind("past_session");
    setApproxDateLabel("");
    setVisibility("gm-secret");
    setBody("");
    setPrivateNotes("");
    setShowForm(true);
    setError(null);
    setFeedback(null);
  }

  function openEditEntry(item: GmCampaignEntry) {
    setEditing(item);
    setTitle(item.title);
    setKind(item.kind);
    setApproxDateLabel(item.approxDateLabel);
    setVisibility(item.visibility);
    setBody(item.body);
    setPrivateNotes(item.privateNotes ?? "");
    setShowForm(true);
    setError(null);
    setFeedback(null);
  }

  async function handleSaveEntry(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const payload = {
        title: title.trim(),
        kind,
        approxDateLabel: approxDateLabel.trim(),
        visibility,
        body,
        privateNotes: privateNotes.trim() || undefined,
        ...(editing ? { expectedRevision: editing.revision } : {}),
      };
      if (editing) {
        await gmFetch(`/api/mesa/${campaignId}/entries/${editing.id}`, {
          method: "PATCH",
          json: payload,
        });
        setFeedback("Registro atualizado.");
      } else {
        await gmFetch(`/api/mesa/${campaignId}/entries`, {
          method: "POST",
          json: payload,
        });
        setFeedback("Registro salvo no diário.");
      }
      setShowForm(false);
      await Promise.all([load(), onOverviewChanged()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar registro.");
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleArchive(item: GmCampaignEntry) {
    setBusy(true);
    setError(null);
    try {
      if (item.archivedAt) {
        await gmFetch(`/api/mesa/${campaignId}/entries/${item.id}`, {
          method: "POST",
          json: { action: "restore" },
        });
      } else {
        await gmFetch(`/api/mesa/${campaignId}/entries/${item.id}`, {
          method: "DELETE",
        });
      }
      await Promise.all([load(), onOverviewChanged()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha na operação.");
    } finally {
      setBusy(false);
    }
  }

  async function handleUploadAsset(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadingAsset(true);
    setError(null);
    setFeedback(null);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("kind", uploadKind);
      form.append("visibility", uploadVisibility);
      const res = await fetch(`/api/mesa/${campaignId}/assets`, {
        method: "POST",
        credentials: "same-origin",
        body: form,
      });
      const data = (await res.json().catch(() => null)) as
        | (GmAssetItem & { error?: string })
        | null;
      if (!res.ok || !data?.id) {
        throw new Error(data?.error ?? `Falha ao enviar anexo (HTTP ${res.status}).`);
      }
      setFeedback(
        data.extractedText
          ? `Anexo "${data.filename}" salvo no Cloudflare R2 com texto extraído localmente (${data.extractedText.length} caracteres).`
          : `Anexo "${data.filename}" salvo com segurança no Cloudflare R2.`,
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao enviar anexo.");
    } finally {
      setUploadingAsset(false);
    }
  }

  async function handleToggleAssetVisibility(asset: GmAssetItem) {
    setBusy(true);
    setError(null);
    try {
      const nextVis: GmContentVisibility =
        asset.visibility === "public" ? "gm-secret" : "public";
      await gmFetch(`/api/mesa/${campaignId}/assets/${asset.id}`, {
        method: "PATCH",
        json: { visibility: nextVis },
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao alterar visibilidade.");
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleAssetArchive(asset: GmAssetItem) {
    setBusy(true);
    setError(null);
    try {
      if (asset.archivedAt) {
        await gmFetch(`/api/mesa/${campaignId}/assets/${asset.id}`, {
          method: "POST",
          json: { action: "restore" },
        });
      } else {
        await gmFetch(`/api/mesa/${campaignId}/assets/${asset.id}`, {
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

  function sendExtractedToImporter(asset: GmAssetItem) {
    if (!asset.extractedText) return;
    setImportRawText(asset.extractedText);
    setImportFilename(asset.filename);
    setImportFormat(asset.filename.toLowerCase().endsWith(".md") ? "markdown" : "text");
    setPreview(null);
    setSubView("import");
    setFeedback(
      `Texto extraído de "${asset.filename}" carregado no importador manual. Clique em pré-visualizar para revisar.`,
    );
  }

  function sendExtractedToNewEntry(asset: GmAssetItem) {
    if (!asset.extractedText) return;
    setEditing(null);
    setTitle(asset.filename.replace(/\.[^.]+$/, ""));
    setKind("handout");
    setApproxDateLabel("");
    setVisibility(asset.visibility);
    setBody(asset.extractedText);
    setPrivateNotes("");
    setShowForm(true);
    setSubView("entries");
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setImportRawText(text);
    setImportFilename(file.name);
    if (file.name.toLowerCase().endsWith(".json")) setImportFormat("json");
    else if (file.name.toLowerCase().endsWith(".md")) setImportFormat("markdown");
    else setImportFormat("text");
    setPreview(null);
  }

  async function handlePreviewImport(e: React.FormEvent) {
    e.preventDefault();
    if (!importRawText.trim()) return;
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const result = await gmFetch<ImportPreviewResult>(`/api/mesa/${campaignId}/import`, {
        method: "POST",
        json: {
          mode: "preview",
          format: importFormat,
          rawText: importRawText,
          filename: importFilename.trim() || undefined,
          defaultVisibility: importDefaultVis,
        },
      });
      setPreview(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao pré-visualizar importação.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCommitImport() {
    if (!preview) return;
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await gmFetch<{ summary: Record<string, number> }>(
        `/api/mesa/${campaignId}/import`,
        {
          method: "POST",
          json: {
            mode: "commit",
            idempotencyKey: newIdempotencyKey("imp"),
            profilePatch: preview.profilePatch,
            hooks: preview.hooks,
            chapters: preview.chapters.map((c) => ({
              resolution: c.resolution,
              existingMatchId: c.existingMatchId,
              payload: c.payload,
            })),
            locations: preview.locations.map((l) => ({
              resolution: l.resolution,
              existingMatchId: l.existingMatchId,
              payload: l.payload,
            })),
            npcs: preview.npcs.map((n) => ({
              resolution: n.resolution,
              existingMatchId: n.existingMatchId,
              payload: n.payload,
            })),
            entries: preview.entries.map((en) => ({
              resolution: en.resolution,
              existingMatchId: en.existingMatchId,
              payload: en.payload,
            })),
            roster: preview.roster.map((r) => ({
              resolution: r.resolution,
              existingMatchId: r.existingMatchId,
              payload: r.payload,
            })),
          },
        },
      );
      const s = res.summary;
      setFeedback(
        `Importação concluída sem gerar XP/combates: +${s.chaptersCreated ?? 0} cap., +${s.npcsCreated ?? 0} NPCs, +${s.locationsCreated ?? 0} locais, +${s.entriesCreated ?? 0} notas, +${s.hooksAdded ?? 0} ganchos (${s.skipped ?? 0} ignorados).`,
      );
      setPreview(null);
      setImportRawText("");
      setImportFilename("");
      await Promise.all([load(), onOverviewChanged()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao confirmar importação.");
    } finally {
      setBusy(false);
    }
  }

  async function handleExportJson() {
    setBusy(true);
    setError(null);
    try {
      const bundle = await gmFetch<Record<string, unknown>>(`/api/mesa/${campaignId}/import`);
      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `campanha-${campaignId.slice(0, 8)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao exportar JSON.");
    } finally {
      setBusy(false);
    }
  }

  function updatePreviewResolution(
    bucket: "chapters" | "locations" | "npcs" | "entries" | "roster",
    draftKey: string,
    resolution: ImportResolution,
  ) {
    setPreview((cur) => {
      if (!cur) return cur;
      return {
        ...cur,
        [bucket]: cur[bucket].map((item) =>
          item.draftKey === draftKey ? { ...item, resolution } : item,
        ),
      };
    });
  }

  const filteredEntries = entries.filter((item) =>
    kindFilter === "all" ? true : item.kind === kindFilter,
  );

  if (loading) {
    return <p className="text-xs text-[#b9a48a]">Carregando diário e arquivos...</p>;
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-[#3a2a1c] bg-[#16100c] p-1 text-xs">
          <button
            type="button"
            onClick={() => setSubView("entries")}
            className={`rounded-lg px-3.5 py-1.5 font-medium ${
              subView === "entries" ? "bg-[#c45c26] text-white" : "text-[#b9a48a]"
            }`}
          >
            Diário & Recaps ({entries.filter((e) => !e.archivedAt).length})
          </button>
          <button
            type="button"
            onClick={() => setSubView("attachments")}
            className={`rounded-lg px-3.5 py-1.5 font-medium ${
              subView === "attachments" ? "bg-[#c45c26] text-white" : "text-[#b9a48a]"
            }`}
          >
            Anexos PDF/DOCX ({assets.filter((a) => !a.archivedAt).length})
          </button>
          {isGm && (
            <button
              type="button"
              onClick={() => setSubView("import")}
              className={`rounded-lg px-3.5 py-1.5 font-medium ${
                subView === "import" ? "bg-[#c45c26] text-white" : "text-[#b9a48a]"
              }`}
            >
              Importar histórico (Manual)
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {subView === "entries" && (
            <select
              value={kindFilter}
              onChange={(e) => setKindFilter(e.target.value as "all" | GmEntryKind)}
              className="rounded-lg border border-[#3a2a1c] bg-[#16100c] px-2.5 py-1.5 text-xs text-[#f3e6d0]"
            >
              <option value="all">Todos os tipos</option>
              {Object.entries(KIND_LABELS).map(([k, lbl]) => (
                <option key={k} value={k}>
                  {lbl}
                </option>
              ))}
            </select>
          )}
          {isGm && subView === "entries" && (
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
                disabled={busy}
                onClick={() => void handleExportJson()}
                className="rounded-lg border border-[#3a2a1c] px-3 py-1.5 text-xs text-[#b9a48a] hover:border-[#d4a054] hover:text-[#f0c36a]"
              >
                Exportar JSON
              </button>
              <button
                type="button"
                onClick={openNewEntry}
                className="rounded-lg bg-[#c45c26] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#d9692f]"
              >
                + Novo registro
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

      {subView === "entries" && isGm && showForm && (
        <form
          onSubmit={handleSaveEntry}
          className="space-y-3 rounded-2xl border border-[#d4a054]/50 bg-[#221812] p-5 text-xs"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#f0c36a]">
              {editing ? "Editar registro do diário" : "Novo registro no diário"}
            </h3>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="text-[#8f7b65] hover:text-white"
            >
              ✕
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <label className="flex flex-col gap-1 text-[#b9a48a] sm:col-span-2">
              Título *
              <input
                required
                minLength={2}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex.: Prólogo · A Queda do Primeiro Deus"
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-[#f3e6d0]"
              />
            </label>
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Tipo
              <select
                value={kind}
                onChange={(e) => setKind(e.target.value as GmEntryKind)}
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-[#f3e6d0]"
              >
                {Object.entries(KIND_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Data aproximada / Sessão
              <input
                value={approxDateLabel}
                onChange={(e) => setApproxDateLabel(e.target.value)}
                placeholder="Ex.: Sessão 02 · Nov/2026"
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-[#f3e6d0]"
              />
            </label>
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Visibilidade
              <select
                value={visibility}
                onChange={(e) => setVisibility(e.target.value as GmContentVisibility)}
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-[#f3e6d0]"
              >
                <option value="gm-secret">Privado do Mestre</option>
                <option value="public">Visível para jogadores</option>
              </select>
            </label>
          </div>

          <label className="flex flex-col gap-1 text-[#b9a48a]">
            Conteúdo (texto / Markdown)
            <textarea
              rows={6}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-2 text-[#f3e6d0]"
            />
          </label>

          <label className="flex flex-col gap-1 text-[#b9a48a]">
            Notas privadas do mestre (nunca visíveis aos jogadores)
            <textarea
              rows={2}
              value={privateNotes}
              onChange={(e) => setPrivateNotes(e.target.value)}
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
              {busy ? "Salvando..." : "Salvar registro"}
            </button>
          </div>
        </form>
      )}

      {subView === "entries" && (
        <div className="space-y-3">
          {filteredEntries.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#3a2a1c] bg-[#1b130f] p-6 text-center text-xs text-[#8f7b65]">
              Nenhum registro no diário ainda. Cadastre sessões passadas, prólogos ou use o
              importador manual.
            </div>
          ) : (
            filteredEntries.map((item) => (
              <article
                key={item.id}
                className={`space-y-2 rounded-2xl border p-4 text-xs ${
                  item.archivedAt
                    ? "border-stone-800 bg-[#16100c]/60 opacity-70"
                    : "border-[#3a2a1c] bg-[#221812]"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-sm font-semibold text-[#f3e6d0]">{item.title}</h4>
                      <span className="rounded-full bg-[#3a2a1c] px-2 py-0.5 text-[10px] text-[#f0c36a]">
                        {KIND_LABELS[item.kind]}
                      </span>
                      {isGm && item.visibility === "gm-secret" && (
                        <span className="rounded-full bg-purple-950/70 px-2 py-0.5 text-[10px] text-purple-200">
                          Privado GM
                        </span>
                      )}
                    </div>
                    {item.approxDateLabel && (
                      <p className="mt-0.5 text-[11px] text-[#8f7b65]">{item.approxDateLabel}</p>
                    )}
                  </div>
                  {isGm && (
                    <div className="flex gap-1.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => openEditEntry(item)}
                        className="rounded border border-[#3a2a1c] px-2 py-0.5 text-[#b9a48a] hover:text-[#f3e6d0]"
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleToggleArchive(item)}
                        className="rounded border border-[#3a2a1c] px-2 py-0.5 text-[#b9a48a] hover:text-red-300"
                      >
                        {item.archivedAt ? "Restaurar" : "Arquivar"}
                      </button>
                    </div>
                  )}
                </div>
                {item.body && (
                  <p className="whitespace-pre-line leading-relaxed text-[#d6c3a9]">{item.body}</p>
                )}
                {isGm && item.privateNotes && (
                  <div className="rounded-xl border border-purple-900/50 bg-purple-950/20 p-2.5 text-[11px] text-purple-200">
                    <strong>[Notas GM]</strong> {item.privateNotes}
                  </div>
                )}
              </article>
            ))
          )}
        </div>
      )}

      {/* Anexos privados (PDF / DOCX / MD / TXT / Handouts via Cloudflare R2 autenticado) */}
      {subView === "attachments" && (
        <div className="space-y-4 text-xs">
          {isGm && !r2Configured && (
            <div className="rounded-xl border border-amber-700/60 bg-amber-950/35 px-4 py-3 text-amber-200">
              <strong>Storage Cloudflare R2 ainda não configurado neste ambiente.</strong> Para
              habilitar upload de PDF, DOCX e imagens privadas, defina{" "}
              <code>R2_ACCOUNT_ID</code>, <code>R2_ACCESS_KEY_ID</code>,{" "}
              <code>R2_ACCESS_SECRET_KEY</code> e <code>R2_BUCKET_NAME</code> no{" "}
              <code>.env.local</code>. O importador manual de texto/Markdown continua funcionando
              normalmente.
            </div>
          )}

          {isGm && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#3a2a1c] bg-[#221812] p-4">
              <div className="space-y-0.5">
                <h3 className="text-sm font-semibold text-[#f0c36a]">
                  Anexar documento ou handout privado (Cloudflare R2)
                </h3>
                <p className="text-[11px] text-[#b9a48a]">
                  Arquivos privados passam sempre por rota autenticada da campanha (sem URL pública
                  exposta). Textos de DOCX/PDF/MD/TXT são extraídos localmente para uso no diário ou
                  importador.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={uploadKind}
                  onChange={(e) =>
                    setUploadKind(e.target.value as "document" | "handout-image")
                  }
                  className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-[#f3e6d0]"
                >
                  <option value="document">Documento (PDF / DOCX / MD / TXT)</option>
                  <option value="handout-image">Handout Imagem (PNG / JPG / WebP)</option>
                </select>
                <select
                  value={uploadVisibility}
                  onChange={(e) => setUploadVisibility(e.target.value as GmContentVisibility)}
                  className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1.5 text-[#f3e6d0]"
                >
                  <option value="gm-secret">Privado do Mestre</option>
                  <option value="public">Visível para jogadores</option>
                </select>
                <label className="cursor-pointer rounded-lg bg-[#c45c26] px-3.5 py-1.5 font-semibold text-white hover:bg-[#d9692f]">
                  {uploadingAsset ? "Enviando..." : "+ Enviar arquivo"}
                  <input
                    type="file"
                    disabled={uploadingAsset}
                    accept={
                      uploadKind === "document"
                        ? ".pdf,.docx,.md,.markdown,.txt"
                        : "image/png,image/jpeg,image/webp"
                    }
                    onChange={(e) => void handleUploadAsset(e)}
                    className="hidden"
                  />
                </label>
              </div>
            </div>
          )}

          {assets.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#3a2a1c] bg-[#1b130f] p-6 text-center text-[#8f7b65]">
              {isGm
                ? "Nenhum anexo enviado ainda. Envie PDFs de aventuras, arquivos DOCX ou imagens de handout."
                : "Nenhum anexo público compartilhado pelo mestre ainda."}
            </div>
          ) : (
            <div className="space-y-3">
              {assets.map((asset) => {
                const isExpanded = expandedAssetId === asset.id;
                const sizeKb = Math.max(1, Math.round(asset.sizeBytes / 1024));
                return (
                  <article
                    key={asset.id}
                    className={`space-y-2.5 rounded-2xl border p-4 ${
                      asset.archivedAt
                        ? "border-stone-800 bg-[#16100c]/60 opacity-70"
                        : "border-[#3a2a1c] bg-[#221812]"
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="text-sm font-semibold text-[#f3e6d0]">
                            {asset.filename}
                          </h4>
                          <span className="rounded-full bg-[#3a2a1c] px-2 py-0.5 text-[10px] text-[#f0c36a]">
                            {asset.kind === "handout-image" ? "Handout Imagem" : "Documento"}
                          </span>
                          <span className="text-[10px] text-[#8f7b65]">{sizeKb} KB</span>
                          {isGm && (
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] ${
                                asset.visibility === "public"
                                  ? "bg-emerald-950/70 text-emerald-200"
                                  : "bg-purple-950/70 text-purple-200"
                              }`}
                            >
                              {asset.visibility === "public" ? "Público" : "Privado GM"}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <a
                          href={asset.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded border border-[#d4a054]/60 px-2.5 py-0.5 font-medium text-[#f0c36a] hover:bg-[#d4a054]/10"
                        >
                          Abrir / Baixar
                        </a>
                        {isGm && asset.extractedText && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedAssetId(isExpanded ? null : asset.id)
                              }
                              className="rounded border border-[#3a2a1c] px-2 py-0.5 text-[#b9a48a] hover:text-[#f3e6d0]"
                            >
                              {isExpanded ? "Ocultar texto" : "Ver texto extraído"}
                            </button>
                            <button
                              type="button"
                              onClick={() => sendExtractedToImporter(asset)}
                              className="rounded border border-sky-700/60 bg-sky-950/35 px-2 py-0.5 text-sky-200 hover:bg-sky-900/40"
                            >
                              Importar no parser
                            </button>
                            <button
                              type="button"
                              onClick={() => sendExtractedToNewEntry(asset)}
                              className="rounded border border-[#3a2a1c] px-2 py-0.5 text-[#b9a48a] hover:text-[#f3e6d0]"
                            >
                              Criar nota
                            </button>
                          </>
                        )}
                        {isGm && (
                          <>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleToggleAssetVisibility(asset)}
                              className="rounded border border-[#3a2a1c] px-2 py-0.5 text-[#b9a48a] hover:text-[#f3e6d0]"
                            >
                              {asset.visibility === "public"
                                ? "Tornar privado"
                                : "Compartilhar"}
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleToggleAssetArchive(asset)}
                              className="rounded border border-[#3a2a1c] px-2 py-0.5 text-[#b9a48a] hover:text-red-300"
                            >
                              {asset.archivedAt ? "Restaurar" : "Arquivar"}
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {asset.kind === "handout-image" && !asset.archivedAt && (
                      <div className="max-h-56 overflow-hidden rounded-xl border border-[#3a2a1c] bg-[#140f0c]">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={asset.url}
                          alt={asset.filename}
                          className="max-h-56 w-auto object-contain"
                        />
                      </div>
                    )}

                    {isGm && isExpanded && asset.extractedText && (
                      <pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3 font-mono text-[11px] text-[#d6c3a9]">
                        {asset.extractedText}
                      </pre>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Importador manual (Markdown / Texto / JSON com rascunho e deduplicação assistida) */}
      {subView === "import" && isGm && (
        <div className="space-y-4 rounded-2xl border border-[#3a2a1c] bg-[#221812] p-5 text-xs">
          <div className="space-y-1">
            <h3 className="text-base font-semibold text-[#f0c36a]">
              Retomar / Importar campanha existente (100% manual)
            </h3>
            <p className="text-[#b9a48a]">
              Cole anotações ou carregue um arquivo <code>.md</code>, <code>.txt</code> ou{" "}
              <code>.json</code>. O parser local identifica seções como{" "}
              <code>## Capítulo 1 [concluído]</code>, <code>## Prólogo</code>, <code>## NPCs</code>,{" "}
              <code>## Locais</code> e <code>## Ganchos</code> sem inventar fatos e sem chamada a IA.
              Para PDF ou DOCX, envie o arquivo na aba <strong>Anexos PDF/DOCX</strong> e clique em{" "}
              <em>Importar no parser</em>.
            </p>
          </div>

          <form onSubmit={handlePreviewImport} className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-1.5 text-[#b9a48a]">
                Formato:
                <select
                  value={importFormat}
                  onChange={(e) =>
                    setImportFormat(e.target.value as "markdown" | "text" | "json")
                  }
                  className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-[#f3e6d0]"
                >
                  <option value="markdown">Markdown (.md)</option>
                  <option value="text">Texto livre (.txt)</option>
                  <option value="json">Pacote JSON (.json)</option>
                </select>
              </label>
              <label className="flex items-center gap-1.5 text-[#b9a48a]">
                Visibilidade padrão:
                <select
                  value={importDefaultVis}
                  onChange={(e) => setImportDefaultVis(e.target.value as GmContentVisibility)}
                  className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-[#f3e6d0]"
                >
                  <option value="gm-secret">Privado do Mestre</option>
                  <option value="public">Público</option>
                </select>
              </label>
              <label className="cursor-pointer rounded-lg border border-[#d4a054]/50 px-3 py-1 text-[#f0c36a] hover:bg-[#d4a054]/10">
                Carregar arquivo local (.md / .txt / .json)
                <input
                  type="file"
                  accept=".md,.markdown,.txt,.json"
                  onChange={(e) => void handleFileSelect(e)}
                  className="hidden"
                />
              </label>
              {importFilename && (
                <span className="text-[11px] text-emerald-300">Arquivo: {importFilename}</span>
              )}
            </div>

            <textarea
              rows={8}
              value={importRawText}
              onChange={(e) => setImportRawText(e.target.value)}
              placeholder={`Exemplo Markdown:\n## Prólogo\nResumo do início da aventura...\n\n## Capítulo 1 - A Queda [concluído]\nO que aconteceu no primeiro arco.\n\n## Capítulo 3 - Santuário das Cinzas [atual]\nOnde o grupo está agora.\n\n## NPCs\n- Irmã Calista — Guardiã sobrevivente\n\n## Ganchos\n- Descobrir quem quebrou o selo`}
              className="w-full rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3 font-mono text-[11px] text-[#f3e6d0]"
            />

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={busy || !importRawText.trim()}
                className="rounded-lg bg-[#3a2a1c] px-4 py-2 font-semibold text-[#f0c36a] hover:bg-[#4e3824] disabled:opacity-50"
              >
                {busy ? "Analisando..." : "Pré-visualizar rascunho e checar duplicatas"}
              </button>
            </div>
          </form>

          {preview && (
            <div className="space-y-4 border-t border-[#3a2a1c] pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-semibold text-[#f0c36a]">
                  Rascunho de importação (revise antes de confirmar)
                </h4>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleCommitImport()}
                  className="rounded-lg bg-[#c45c26] px-4 py-2 text-xs font-semibold text-white hover:bg-[#d9692f] disabled:opacity-50"
                >
                  {busy ? "Importando..." : "Confirmar importação selecionada"}
                </button>
              </div>

              {(
                [
                  ["chapters", "Capítulos", preview.chapters],
                  ["entries", "Registros de Diário", preview.entries],
                  ["npcs", "NPCs", preview.npcs],
                  ["locations", "Locais", preview.locations],
                  ["roster", "Elenco", preview.roster],
                ] as const
              ).map(([bucket, label, list]) => {
                if (list.length === 0) return null;
                return (
                  <div key={bucket} className="space-y-2">
                    <p className="font-semibold text-[#d4a054]">
                      {label} ({list.length})
                    </p>
                    {list.map((item) => {
                      const displayTitle =
                        "title" in item.payload ? item.payload.title : item.payload.name;
                      return (
                        <div
                          key={item.draftKey}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#3a2a1c] bg-[#16100c] p-2.5"
                        >
                          <div className="min-w-0">
                            <p className="font-medium text-[#f3e6d0]">{displayTitle}</p>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                              <span
                                className={`rounded border px-1.5 py-0.5 ${DUP_BADGE[item.duplicateStatus] ?? ""}`}
                              >
                                {item.duplicateStatus === "new"
                                  ? "Novo"
                                  : item.duplicateStatus === "exact_duplicate"
                                    ? "Duplicata exata"
                                    : "Possível duplicata"}
                              </span>
                              {item.existingMatchLabel && (
                                <span className="text-[#8f7b65]">
                                  Match: {item.existingMatchLabel}
                                </span>
                              )}
                            </div>
                          </div>
                          <select
                            value={item.resolution}
                            onChange={(e) =>
                              updatePreviewResolution(
                                bucket,
                                item.draftKey,
                                e.target.value as ImportResolution,
                              )
                            }
                            className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-[11px] text-[#f3e6d0]"
                          >
                            <option value="import">Criar novo</option>
                            {item.existingMatchId && (
                              <option value="update">Atualizar existente</option>
                            )}
                            <option value="skip">Ignorar</option>
                          </select>
                        </div>
                      );
                    })}
                  </div>
                );
              })}

              {preview.hooks.length > 0 && (
                <div className="space-y-1">
                  <p className="font-semibold text-[#d4a054]">
                    Ganchos narrativos ({preview.hooks.length})
                  </p>
                  <ul className="space-y-1 text-[#d6c3a9]">
                    {preview.hooks.map((h) => (
                      <li key={h.id}>• {h.text}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
