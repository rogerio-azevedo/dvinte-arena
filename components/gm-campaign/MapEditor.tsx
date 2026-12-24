"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  FLOOR_STYLE_COLORS,
  MAP_CATEGORY_LABELS,
  MAP_PROP_CATALOG,
  compileMapDraftToArenaMap,
  getMapPropEntry,
  type GmCustomMapDetail,
  type GmMapAmbientLight,
  type GmMapCardinal,
  type GmMapCategory,
  type GmMapDoorState,
  type GmMapDraft,
  type GmMapElevationKind,
  type GmMapFloorStyle,
  type GmMapVisibility,
  type MapPropKind,
} from "@/lib/game/gm-campaign/map-draft";
import {
  MAX_BLANK_MAP_DIMENSION,
  MIN_BLANK_MAP_DIMENSION,
} from "@/lib/game/gm-campaign/map-ref";
import { MapPreview3D } from "./MapPreview3D";
import { gmFetch } from "./client-api";

type EditorTool =
  | "select"
  | "wall"
  | "door"
  | "prop"
  | "elevation"
  | "spawn"
  | "note"
  | "erase";

interface MapEditorProps {
  campaignId: string;
  initialMap: GmCustomMapDetail & {
    revisions?: Array<{ id: string; revisionNumber: number; publishedAt: string }>;
  };
  onBack: () => void;
  onSaved: () => Promise<void>;
}

const MAX_UNDO = 60;

export function MapEditor({
  campaignId,
  initialMap,
  onBack,
  onSaved,
}: MapEditorProps) {
  const [mapMeta, setMapMeta] = useState(initialMap);
  const [title, setTitle] = useState(initialMap.title);
  const [description, setDescription] = useState(initialMap.description);
  const [category, setCategory] = useState<GmMapCategory>(initialMap.category);

  // Estado do rascunho + pilhas Undo / Redo
  const [draft, setDraft] = useState<GmMapDraft>(() => structuredClone(initialMap.draft));
  const [undoStack, setUndoStack] = useState<GmMapDraft[]>([]);
  const [redoStack, setRedoStack] = useState<GmMapDraft[]>([]);
  const [savedJson, setSavedJson] = useState(() => JSON.stringify(initialMap.draft));

  // Ferramentas
  const [tool, setTool] = useState<EditorTool>("wall");
  const [viewMode, setViewMode] = useState<"2d" | "split" | "3d">("split");
  const [previewRole, setPreviewRole] = useState<"gm" | "player">("gm");
  const [selectedCell, setSelectedCell] = useState<string | null>(null);
  const paintingRef = useRef(false);

  // Opções da ferramenta ativa
  const [doorOrientation, setDoorOrientation] = useState<"h" | "v">("h");
  const [doorState, setDoorState] = useState<GmMapDoorState>("closed");
  const [propKind, setPropKind] = useState<MapPropKind>("chest");
  const [propRotation, setPropRotation] = useState(0);
  const [propBlocksMove, setPropBlocksMove] = useState(true);
  const [propBlocksVision, setPropBlocksVision] = useState(false);
  const [propVisibility, setPropVisibility] = useState<GmMapVisibility>("public");
  const [elevKind, setElevKind] = useState<GmMapElevationKind>("ledge");
  const [elevFeet, setElevFeet] = useState(5);
  const [rampDir, setRampDir] = useState<GmMapCardinal>("e");
  const [spawnKind, setSpawnKind] = useState<"party" | "enemy" | "npc">("party");
  const [noteText, setNoteText] = useState("");
  const [noteVisibility, setNoteVisibility] = useState<GmMapVisibility>("gm-secret");

  const [busy, setBusy] = useState(false);
  const [uploadingBg, setUploadingBg] = useState(false);
  const [showBgPanel, setShowBgPanel] = useState(Boolean(initialMap.draft.floor.backgroundUrl));
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const idSeqRef = useRef(1);

  const commitDraft = useCallback((updater: (prev: GmMapDraft) => GmMapDraft) => {
    setDraft((prev) => {
      const next = updater(structuredClone(prev));
      setUndoStack((stack) => [...stack.slice(-(MAX_UNDO - 1)), prev]);
      setRedoStack([]);
      return next;
    });
  }, []);

  const handleUndo = useCallback(() => {
    setUndoStack((stack) => {
      if (stack.length === 0) return stack;
      const previous = stack[stack.length - 1]!;
      setDraft((cur) => {
        setRedoStack((r) => [...r, cur]);
        return previous;
      });
      return stack.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setRedoStack((stack) => {
      if (stack.length === 0) return stack;
      const next = stack[stack.length - 1]!;
      setDraft((cur) => {
        setUndoStack((u) => [...u, cur]);
        return next;
      });
      return stack.slice(0, -1);
    });
  }, []);

  // Atalhos Ctrl/Cmd+Z e Ctrl/Cmd+Shift+Z
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (!(ev.metaKey || ev.ctrlKey)) return;
      if (ev.key.toLowerCase() === "z") {
        if (
          document.activeElement instanceof HTMLInputElement ||
          document.activeElement instanceof HTMLTextAreaElement
        ) {
          return;
        }
        ev.preventDefault();
        if (ev.shiftKey) handleRedo();
        else handleUndo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [handleUndo, handleRedo]);

  const effectiveDraft = useMemo<GmMapDraft>(
    () => ({ ...draft, title: title.trim() || draft.title }),
    [draft, title],
  );
  const compiled = useMemo(
    () => compileMapDraftToArenaMap(effectiveDraft),
    [effectiveDraft],
  );
  const isDirty = JSON.stringify(effectiveDraft) !== savedJson;

  const wallSet = useMemo(() => new Set(draft.walls), [draft.walls]);
  const doorByCell = useMemo(
    () => new Map(draft.doors.map((d) => [d.cell, d])),
    [draft.doors],
  );
  const propByCell = useMemo(
    () => new Map(draft.props.map((p) => [p.cell, p])),
    [draft.props],
  );
  const elevByCell = useMemo(
    () => new Map(draft.elevations.map((e) => [e.cell, e])),
    [draft.elevations],
  );
  const spawnByCell = useMemo(
    () => new Map(draft.spawns.map((s) => [s.cell, s])),
    [draft.spawns],
  );
  const noteByCell = useMemo(
    () => new Map(draft.notes.map((n) => [n.cell, n])),
    [draft.notes],
  );

  function nextId(prefix: string): string {
    idSeqRef.current += 1;
    return `${prefix}-${Date.now().toString(36)}-${idSeqRef.current}`;
  }

  function applyToolAt(cell: string, isDrag = false) {
    setSelectedCell(cell);
    if (tool === "select") return;

    commitDraft((d) => {
      if (tool === "erase") {
        d.walls = d.walls.filter((c) => c !== cell);
        d.doors = d.doors.filter((item) => item.cell !== cell);
        d.props = d.props.filter((item) => item.cell !== cell);
        d.elevations = d.elevations.filter((item) => item.cell !== cell);
        d.spawns = d.spawns.filter((item) => item.cell !== cell);
        d.notes = d.notes.filter((item) => item.cell !== cell);
        return d;
      }

      if (tool === "wall") {
        const exists = d.walls.includes(cell);
        if (isDrag && exists) return d;
        if (exists) {
          d.walls = d.walls.filter((c) => c !== cell);
        } else {
          d.walls.push(cell);
          // Evita conflito parede + elevação caminhável na mesma célula
          d.elevations = d.elevations.filter((e) => e.cell !== cell);
          d.doors = d.doors.filter((dr) => dr.cell !== cell);
        }
        return d;
      }

      if (isDrag) return d;

      if (tool === "door") {
        d.walls = d.walls.filter((c) => c !== cell);
        d.elevations = d.elevations.filter((e) => e.cell !== cell);
        const existing = d.doors.find((dr) => dr.cell === cell);
        if (existing) {
          existing.state =
            existing.state === "closed"
              ? "open"
              : existing.state === "open"
                ? "locked"
                : existing.state === "locked"
                  ? "secret"
                  : "closed";
          existing.visibility = existing.state === "secret" ? "gm-secret" : "public";
        } else {
          d.doors.push({
            id: nextId("door"),
            cell,
            orientation: doorOrientation,
            state: doorState,
            visibility: doorState === "secret" ? "gm-secret" : "public",
          });
        }
        return d;
      }

      if (tool === "prop") {
        d.props = d.props.filter((p) => p.cell !== cell);
        const entry = getMapPropEntry(propKind);
        if (propBlocksMove) {
          d.elevations = d.elevations.filter((e) => e.cell !== cell);
        }
        d.props.push({
          id: nextId("prop"),
          kind: propKind,
          label: entry.label,
          cell,
          scale: 1,
          rotationDeg: propRotation,
          blocksMovement: propBlocksMove,
          blocksVision: propBlocksVision,
          visibility: propVisibility,
        });
        return d;
      }

      if (tool === "elevation") {
        d.walls = d.walls.filter((c) => c !== cell);
        d.doors = d.doors.filter((dr) => dr.cell !== cell);
        d.elevations = d.elevations.filter((e) => e.cell !== cell);
        d.elevations.push({
          cell,
          elevationFeet: elevKind === "ramp" ? 0 : elevFeet,
          kind: elevKind,
          ...(elevKind === "ramp" ? { rampDirection: rampDir } : {}),
        });
        return d;
      }

      if (tool === "spawn") {
        d.spawns = d.spawns.filter((s) => s.cell !== cell);
        d.spawns.push({
          id: nextId("sp"),
          kind: spawnKind,
          cell,
          label:
            spawnKind === "party"
              ? "Spawn Herói"
              : spawnKind === "enemy"
                ? "Spawn Inimigo"
                : "Spawn NPC",
        });
        return d;
      }

      if (tool === "note") {
        const text = noteText.trim() || "Nota do mestre";
        d.notes = d.notes.filter((n) => n.cell !== cell);
        d.notes.push({
          id: nextId("note"),
          cell,
          text,
          visibility: noteVisibility,
        });
        return d;
      }

      return d;
    });
  }

  function handleResize(nextW: number, nextH: number) {
    const w = Math.max(MIN_BLANK_MAP_DIMENSION, Math.min(MAX_BLANK_MAP_DIMENSION, nextW));
    const h = Math.max(MIN_BLANK_MAP_DIMENSION, Math.min(MAX_BLANK_MAP_DIMENSION, nextH));
    const inBounds = (cell: string) => {
      const [x, y] = cell.split(",").map(Number);
      return Number.isFinite(x) && Number.isFinite(y) && x! < w && y! < h;
    };
    commitDraft((d) => {
      d.width = w;
      d.height = h;
      d.walls = d.walls.filter(inBounds);
      d.doors = d.doors.filter((dr) => inBounds(dr.cell));
      d.props = d.props.filter((p) => inBounds(p.cell));
      d.elevations = d.elevations.filter((e) => inBounds(e.cell));
      d.spawns = d.spawns.filter((s) => inBounds(s.cell));
      d.notes = d.notes.filter((n) => inBounds(n.cell));
      return d;
    });
  }

  async function handleSaveDraft() {
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const updated = await gmFetch<GmCustomMapDetail>(
        `/api/mesa/${campaignId}/maps/${mapMeta.id}`,
        {
          method: "PATCH",
          json: {
            title: title.trim() || mapMeta.title,
            description: description.trim(),
            category,
            draft: effectiveDraft,
            expectedRevision: mapMeta.revision,
          },
        },
      );
      setMapMeta((cur) => ({ ...cur, ...updated }));
      setSavedJson(JSON.stringify(updated.draft));
      setFeedback(`Rascunho salvo (rev. ${updated.revision}) e thumbnail atualizada.`);
      await onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao salvar rascunho.");
    } finally {
      setBusy(false);
    }
  }

  async function handlePublishRevision() {
    if (compiled.errors.length > 0) {
      setError(compiled.errors[0]!);
      return;
    }
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await gmFetch<{
        map: GmCustomMapDetail;
        revisionId: string;
        revisionNumber: number;
      }>(`/api/mesa/${campaignId}/maps/${mapMeta.id}`, {
        method: "POST",
        json: {
          action: "publish",
          draft: effectiveDraft,
          expectedRevision: mapMeta.revision,
        },
      });
      setMapMeta((cur) => ({ ...cur, ...res.map }));
      setSavedJson(JSON.stringify(res.map.draft));
      setFeedback(
        `Revisão imutável v${res.revisionNumber} publicada e validada para encontros!`,
      );
      await onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao publicar revisão do mapa.");
    } finally {
      setBusy(false);
    }
  }

  async function handleUploadBackground(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadingBg(true);
    setError(null);
    setFeedback(null);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("kind", "map-background");
      form.append("visibility", "public");
      form.append("linkedMapId", mapMeta.id);
      const res = await fetch(`/api/mesa/${campaignId}/assets`, {
        method: "POST",
        credentials: "same-origin",
        body: form,
      });
      const data = (await res.json().catch(() => null)) as
        | { id?: string; url?: string; error?: string }
        | null;
      if (!res.ok || !data?.id || !data?.url) {
        throw new Error(data?.error ?? `Falha ao enviar imagem (HTTP ${res.status}).`);
      }
      commitDraft((d) => {
        d.floor.backgroundAssetId = data.id;
        d.floor.backgroundUrl = data.url;
        d.floor.backgroundTransform = {
          scale: 1,
          offsetX: 0,
          offsetY: 0,
          rotationDeg: 0,
          extendEdgeColor: d.floor.color,
        };
        return d;
      });
      setShowBgPanel(true);
      setFeedback(
        "Imagem de fundo enviada ao Cloudflare R2! Ajuste o alinhamento e salve/publique o mapa.",
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao enviar imagem de fundo.");
    } finally {
      setUploadingBg(false);
    }
  }

  function updateBgTransform(
    patch: Partial<{
      scale: number;
      offsetX: number;
      offsetY: number;
      rotationDeg: number;
      extendEdgeColor: string;
    }>,
  ) {
    commitDraft((d) => {
      const cur = d.floor.backgroundTransform ?? {
        scale: 1,
        offsetX: 0,
        offsetY: 0,
        rotationDeg: 0,
        extendEdgeColor: d.floor.color,
      };
      d.floor.backgroundTransform = { ...cur, ...patch };
      return d;
    });
  }

  function handleRemoveBackground() {
    commitDraft((d) => {
      delete d.floor.backgroundAssetId;
      delete d.floor.backgroundUrl;
      delete d.floor.backgroundTransform;
      return d;
    });
  }

  function handleExportJson() {
    const payload = {
      schemaVersion: 1,
      kind: "dvinte-gm-map",
      category,
      description,
      tags: mapMeta.tags,
      draft: effectiveDraft,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${effectiveDraft.title.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "mapa"}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const selectedProp = selectedCell ? propByCell.get(selectedCell) : undefined;
  const selectedDoor = selectedCell ? doorByCell.get(selectedCell) : undefined;

  return (
    <div
      className="space-y-4"
      onPointerUp={() => {
        paintingRef.current = false;
      }}
    >
      {/* Cabeçalho do Editor */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#3a2a1c] bg-[#221812] p-4">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="rounded-lg border border-[#3a2a1c] px-3 py-1.5 text-xs text-[#b9a48a] hover:text-[#f0c36a]"
          >
            ← Biblioteca
          </button>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                aria-label="Título do mapa"
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1 text-sm font-semibold text-[#f3e6d0]"
              />
              <span className="rounded-full bg-[#3a2a1c] px-2 py-0.5 text-[10px] text-[#f0c36a]">
                {mapMeta.latestRevisionNumber > 0
                  ? `Publicado v${mapMeta.latestRevisionNumber}`
                  : "Rascunho"}
              </span>
              {isDirty && (
                <span className="rounded-full bg-amber-950/70 px-2 py-0.5 text-[10px] text-amber-200">
                  Não salvo
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <button
            type="button"
            disabled={undoStack.length === 0}
            onClick={handleUndo}
            title="Desfazer (Ctrl+Z)"
            className="rounded-lg border border-[#3a2a1c] px-2.5 py-1.5 text-[#e6d7be] hover:border-[#d4a054] disabled:opacity-40"
          >
            ↶ Desfazer ({undoStack.length})
          </button>
          <button
            type="button"
            disabled={redoStack.length === 0}
            onClick={handleRedo}
            title="Refazer (Ctrl+Shift+Z)"
            className="rounded-lg border border-[#3a2a1c] px-2.5 py-1.5 text-[#e6d7be] hover:border-[#d4a054] disabled:opacity-40"
          >
            ↷ Refazer
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            className="rounded-lg border border-[#3a2a1c] px-2.5 py-1.5 text-[#b9a48a] hover:text-[#f0c36a]"
          >
            Exportar JSON
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSaveDraft()}
            className="rounded-lg border border-[#d4a054]/60 px-3 py-1.5 font-medium text-[#f0c36a] hover:bg-[#d4a054]/10 disabled:opacity-50"
          >
            Salvar rascunho
          </button>
          <button
            type="button"
            disabled={busy || compiled.errors.length > 0}
            onClick={() => void handlePublishRevision()}
            className="rounded-lg bg-[#c45c26] px-3.5 py-1.5 font-semibold text-white hover:bg-[#d9692f] disabled:opacity-50"
          >
            Publicar revisão
          </button>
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
      {compiled.errors.length > 0 && (
        <div className="rounded-xl border border-amber-700/60 bg-amber-950/40 px-4 py-2.5 text-xs text-amber-200">
          <strong>Validação de colisões/terreno:</strong> {compiled.errors[0]}
        </div>
      )}

      {/* Barra de Ferramentas & Configurações do Mapa */}
      <div className="space-y-3 rounded-2xl border border-[#3a2a1c] bg-[#221812] p-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ["wall", "Parede"],
                ["door", "Porta"],
                ["prop", "Objeto 3D"],
                ["elevation", "Altura / Escada"],
                ["spawn", "Spawn"],
                ["note", "Nota"],
                ["select", "Inspecionar"],
                ["erase", "Borracha"],
              ] as const
            ).map(([id, lbl]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTool(id)}
                className={`rounded-lg px-3 py-1.5 font-medium transition ${
                  tool === id
                    ? "bg-[#c45c26] text-white"
                    : "border border-[#3a2a1c] bg-[#16100c] text-[#b9a48a] hover:text-[#f3e6d0]"
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex rounded-lg border border-[#3a2a1c] bg-[#140f0c] p-0.5 text-[11px]">
              {(
                [
                  ["2d", "Grade 2D"],
                  ["split", "2D + 3D"],
                  ["3d", "Prévia 3D"],
                ] as const
              ).map(([m, lbl]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setViewMode(m)}
                  className={`rounded px-2 py-0.5 ${
                    viewMode === m ? "bg-[#3a2a1c] text-[#f0c36a]" : "text-[#8f7b65]"
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setPreviewRole((r) => (r === "gm" ? "player" : "gm"))}
              className={`rounded-lg border px-2.5 py-1 text-[11px] ${
                previewRole === "player"
                  ? "border-sky-600 bg-sky-950/50 text-sky-200"
                  : "border-[#3a2a1c] text-[#b9a48a]"
              }`}
            >
              {previewRole === "player" ? "Prévia: Jogador (sem segredos)" : "Prévia: Mestre"}
            </button>
          </div>
        </div>

        {/* Opções contextuais da ferramenta */}
        <div className="flex flex-wrap items-center gap-3 border-t border-[#3a2a1c] pt-2.5 text-[11px] text-[#b9a48a]">
          {tool === "door" && (
            <>
              <label className="flex items-center gap-1.5">
                Orientação:
                <select
                  value={doorOrientation}
                  onChange={(e) => setDoorOrientation(e.target.value as "h" | "v")}
                  className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-[#f3e6d0]"
                >
                  <option value="h">Horizontal</option>
                  <option value="v">Vertical</option>
                </select>
              </label>
              <label className="flex items-center gap-1.5">
                Estado inicial:
                <select
                  value={doorState}
                  onChange={(e) => setDoorState(e.target.value as GmMapDoorState)}
                  className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-[#f3e6d0]"
                >
                  <option value="closed">Fechada (bloqueia)</option>
                  <option value="open">Aberta (livre)</option>
                  <option value="locked">Trancada</option>
                  <option value="secret">Secreta (só GM)</option>
                </select>
              </label>
              <span className="text-[#8f7b65]">Clique em uma porta existente para alternar estado.</span>
            </>
          )}

          {tool === "prop" && (
            <>
              <label className="flex items-center gap-1.5">
                Ativo 3D (KayKit CC0):
                <select
                  value={propKind}
                  onChange={(e) => {
                    const k = e.target.value as MapPropKind;
                    const meta = getMapPropEntry(k);
                    setPropKind(k);
                    setPropBlocksMove(meta.defaultBlocksMovement);
                    setPropBlocksVision(meta.defaultBlocksVision);
                  }}
                  className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-[#f3e6d0]"
                >
                  {MAP_PROP_CATALOG.map((p) => (
                    <option key={p.kind} value={p.kind}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex items-center gap-1.5">
                Rotação:
                <select
                  value={propRotation}
                  onChange={(e) => setPropRotation(Number(e.target.value))}
                  className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-[#f3e6d0]"
                >
                  <option value={0}>0°</option>
                  <option value={90}>90°</option>
                  <option value={180}>180°</option>
                  <option value={270}>270°</option>
                </select>
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={propBlocksMove}
                  onChange={(e) => setPropBlocksMove(e.target.checked)}
                  className="accent-[#c45c26]"
                />
                Bloqueia movimento
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={propBlocksVision}
                  onChange={(e) => setPropBlocksVision(e.target.checked)}
                  className="accent-[#c45c26]"
                />
                Bloqueia visão
              </label>
              <select
                value={propVisibility}
                onChange={(e) => setPropVisibility(e.target.value as GmMapVisibility)}
                className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-[#f3e6d0]"
              >
                <option value="public">Visível</option>
                <option value="gm-secret">Oculto (GM)</option>
              </select>
              {(propKind === "candles" || propKind === "shelf") && (
                <span className="text-[11px] text-amber-300/90">
                  Decorativo: não emite luz dinâmica no Cloud of War (use fontes de luz da sessão ou tochas dos heróis).
                </span>
              )}
            </>
          )}

          {tool === "elevation" && (
            <>
              <label className="flex items-center gap-1.5">
                Tipo:
                <select
                  value={elevKind}
                  onChange={(e) => setElevKind(e.target.value as GmMapElevationKind)}
                  className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-[#f3e6d0]"
                >
                  <option value="ledge">Plataforma / Patamar</option>
                  <option value="stairs">Escada (conecta níveis)</option>
                  <option value="ramp">Rampa caminhável</option>
                  <option value="crate-top">Caixote escalável</option>
                </select>
              </label>
              {elevKind !== "ramp" ? (
                <label className="flex items-center gap-1.5">
                  Altura:
                  <select
                    value={elevFeet}
                    onChange={(e) => setElevFeet(Number(e.target.value))}
                    className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-[#f3e6d0]"
                  >
                    {elevKind === "stairs" && <option value={0}>0 pés (degrau térreo)</option>}
                    <option value={5}>5 pés (1,5 m)</option>
                    <option value={10}>10 pés (3,0 m)</option>
                    <option value={15}>15 pés (4,5 m)</option>
                  </select>
                </label>
              ) : (
                <label className="flex items-center gap-1.5">
                  Sobe para:
                  <select
                    value={rampDir}
                    onChange={(e) => setRampDir(e.target.value as GmMapCardinal)}
                    className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-[#f3e6d0]"
                  >
                    <option value="n">Norte (↑)</option>
                    <option value="s">Sul (↓)</option>
                    <option value="e">Leste (→)</option>
                    <option value="w">Oeste (←)</option>
                  </select>
                </label>
              )}
            </>
          )}

          {tool === "spawn" && (
            <label className="flex items-center gap-1.5">
              Tipo de spawn:
              <select
                value={spawnKind}
                onChange={(e) => setSpawnKind(e.target.value as "party" | "enemy" | "npc")}
                className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-[#f3e6d0]"
              >
                <option value="party">Heróis (azul)</option>
                <option value="enemy">Inimigos (laranja)</option>
                <option value="npc">NPCs (verde)</option>
              </select>
            </label>
          )}

          {tool === "note" && (
            <>
              <input
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                placeholder="Texto da nota na célula..."
                className="w-60 rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-[#f3e6d0]"
              />
              <select
                value={noteVisibility}
                onChange={(e) => setNoteVisibility(e.target.value as GmMapVisibility)}
                className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-[#f3e6d0]"
              >
                <option value="gm-secret">Nota secreta (GM)</option>
                <option value="public">Nota pública</option>
              </select>
            </>
          )}

          {(tool === "wall" || tool === "erase" || tool === "select") && (
            <span className="text-[#8f7b65]">
              {tool === "wall"
                ? "Clique ou arraste na grade para pintar/remover paredes."
                : tool === "erase"
                  ? "Clique ou arraste para limpar paredes, portas, objetos e elevações."
                  : "Clique em uma célula para inspecionar e ajustar propriedades do objeto/porta."}
            </span>
          )}
        </div>

        {/* Dimensões, piso e iluminação */}
        <div className="flex flex-wrap items-center gap-3 border-t border-[#3a2a1c] pt-2.5 text-[11px] text-[#b9a48a]">
          <label className="flex items-center gap-1">
            Largura:
            <input
              type="number"
              min={MIN_BLANK_MAP_DIMENSION}
              max={MAX_BLANK_MAP_DIMENSION}
              value={draft.width}
              onChange={(e) => handleResize(Number(e.target.value) || 16, draft.height)}
              className="w-14 rounded border border-[#3a2a1c] bg-[#140f0c] px-1.5 py-0.5 text-[#f3e6d0]"
            />
          </label>
          <label className="flex items-center gap-1">
            Altura:
            <input
              type="number"
              min={MIN_BLANK_MAP_DIMENSION}
              max={MAX_BLANK_MAP_DIMENSION}
              value={draft.height}
              onChange={(e) => handleResize(draft.width, Number(e.target.value) || 12)}
              className="w-14 rounded border border-[#3a2a1c] bg-[#140f0c] px-1.5 py-0.5 text-[#f3e6d0]"
            />
          </label>
          <label className="flex items-center gap-1">
            Categoria:
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as GmMapCategory)}
              className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-0.5 text-[#f3e6d0]"
            >
              {Object.entries(MAP_CATEGORY_LABELS).map(([k, lbl]) => (
                <option key={k} value={k}>
                  {lbl}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-1">
            Piso:
            <select
              value={draft.floor.style}
              onChange={(e) => {
                const style = e.target.value as GmMapFloorStyle;
                commitDraft((d) => {
                  d.floor.style = style;
                  d.floor.color = FLOOR_STYLE_COLORS[style];
                  return d;
                });
              }}
              className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-0.5 text-[#f3e6d0]"
            >
              <option value="stone">Pedra</option>
              <option value="slate">Ardósia / Cripta</option>
              <option value="earth">Terra / Mina</option>
              <option value="wood">Tabuado</option>
              <option value="grass">Grama / Floresta</option>
              <option value="sand">Areia / Arena</option>
            </select>
          </label>
          <label className="flex items-center gap-1">
            Luz:
            <select
              value={draft.ambientLight}
              onChange={(e) => {
                const ambientLight = e.target.value as GmMapAmbientLight;
                commitDraft((d) => {
                  d.ambientLight = ambientLight;
                  return d;
                });
              }}
              className="rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-0.5 text-[#f3e6d0]"
            >
              <option value="bright">Clara (dia/salão)</option>
              <option value="dim">Penumbra</option>
              <option value="darkness">Escuridão (masmorra)</option>
            </select>
          </label>
          <input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Descrição curta do mapa..."
            className="min-w-44 flex-1 rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-0.5 text-[#f3e6d0]"
          />
          <button
            type="button"
            onClick={() => setShowBgPanel((v) => !v)}
            className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium ${
              draft.floor.backgroundUrl
                ? "border-emerald-700/70 bg-emerald-950/40 text-emerald-200"
                : "border-[#3a2a1c] text-[#b9a48a] hover:border-[#d4a054] hover:text-[#f0c36a]"
            }`}
          >
            {draft.floor.backgroundUrl ? "Imagem de fundo ativa" : "Imagem de fundo (R2)"}
          </button>
        </div>

        {/* Painel de Imagem de Fundo (Onda C2 · Cloudflare R2 privado autenticado) */}
        {showBgPanel && (
          <div className="space-y-2.5 rounded-xl border border-[#3a2a1c] bg-[#16100c] p-3 text-[11px] text-[#b9a48a]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <strong className="text-[#f0c36a]">Imagem de fundo (arte do battlemap)</strong>
                <p className="text-[10px] text-[#8f7b65]">
                  A imagem é puramente visual (PNG/JPEG/WebP até 4 MB). Paredes, portas, objetos e
                  elevações continuam ditando colisões e linha de visão.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="cursor-pointer rounded-lg border border-[#d4a054]/60 px-2.5 py-1 font-medium text-[#f0c36a] hover:bg-[#d4a054]/10">
                  {uploadingBg ? "Enviando..." : "Enviar imagem (R2)"}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    disabled={uploadingBg}
                    onChange={(e) => void handleUploadBackground(e)}
                    className="hidden"
                  />
                </label>
                {draft.floor.backgroundUrl && (
                  <button
                    type="button"
                    onClick={handleRemoveBackground}
                    className="rounded-lg border border-red-900/60 px-2.5 py-1 text-red-300 hover:bg-red-950/40"
                  >
                    Remover imagem
                  </button>
                )}
              </div>
            </div>

            {draft.floor.backgroundUrl && (
              <div className="grid gap-2.5 border-t border-[#3a2a1c] pt-2.5 sm:grid-cols-2 lg:grid-cols-5">
                <label className="flex flex-col gap-1">
                  Escala ({(draft.floor.backgroundTransform?.scale ?? 1).toFixed(2)}×)
                  <input
                    type="range"
                    min={0.5}
                    max={4}
                    step={0.05}
                    value={draft.floor.backgroundTransform?.scale ?? 1}
                    onChange={(e) => updateBgTransform({ scale: Number(e.target.value) })}
                    className="accent-[#c45c26]"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  Deslocar X ({(draft.floor.backgroundTransform?.offsetX ?? 0).toFixed(2)} cél.)
                  <input
                    type="range"
                    min={-10}
                    max={10}
                    step={0.25}
                    value={draft.floor.backgroundTransform?.offsetX ?? 0}
                    onChange={(e) => updateBgTransform({ offsetX: Number(e.target.value) })}
                    className="accent-[#c45c26]"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  Deslocar Y ({(draft.floor.backgroundTransform?.offsetY ?? 0).toFixed(2)} cél.)
                  <input
                    type="range"
                    min={-10}
                    max={10}
                    step={0.25}
                    value={draft.floor.backgroundTransform?.offsetY ?? 0}
                    onChange={(e) => updateBgTransform({ offsetY: Number(e.target.value) })}
                    className="accent-[#c45c26]"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  Rotação ({draft.floor.backgroundTransform?.rotationDeg ?? 0}°)
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    step={5}
                    value={draft.floor.backgroundTransform?.rotationDeg ?? 0}
                    onChange={(e) => updateBgTransform({ rotationDeg: Number(e.target.value) })}
                    className="accent-[#c45c26]"
                  />
                </label>
                <div className="flex items-end justify-between gap-2">
                  <label className="flex flex-col gap-1">
                    Cor da borda
                    <input
                      type="color"
                      value={draft.floor.backgroundTransform?.extendEdgeColor ?? draft.floor.color}
                      onChange={(e) => updateBgTransform({ extendEdgeColor: e.target.value })}
                      className="h-7 w-12 cursor-pointer rounded border border-[#3a2a1c] bg-[#140f0c]"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      updateBgTransform({
                        scale: 1,
                        offsetX: 0,
                        offsetY: 0,
                        rotationDeg: 0,
                        extendEdgeColor: draft.floor.color,
                      })
                    }
                    className="rounded border border-[#3a2a1c] px-2 py-1 text-[10px] text-[#e6d7be] hover:border-[#d4a054]"
                  >
                    Resetar
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Área principal: Grade 2D + Prévia 3D */}
      <div
        className={`grid gap-4 ${viewMode === "split" ? "xl:grid-cols-2" : "grid-cols-1"}`}
      >
        {viewMode !== "3d" && (
          <div className="space-y-2 rounded-2xl border border-[#3a2a1c] bg-[#18110d] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#8f7b65]">
              <span>
                Grade {draft.width}×{draft.height} ({draft.walls.length} paredes ·{" "}
                {draft.doors.length} portas · {draft.props.length} objetos ·{" "}
                {draft.elevations.length} elevações)
              </span>
              {selectedCell && <span className="text-[#f0c36a]">Célula: ({selectedCell})</span>}
            </div>
            <div
              className="relative overflow-x-auto rounded-xl border border-[#3a2a1c] p-2"
              style={{
                backgroundColor:
                  draft.floor.backgroundTransform?.extendEdgeColor ?? "#120d0a",
              }}
            >
              {draft.floor.backgroundUrl && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-2 overflow-hidden rounded-lg opacity-65"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={draft.floor.backgroundUrl}
                    alt=""
                    className="h-full w-full object-cover"
                    style={{
                      transform: `translate(${((draft.floor.backgroundTransform?.offsetX ?? 0) / draft.width) * 100}%, ${((draft.floor.backgroundTransform?.offsetY ?? 0) / draft.height) * 100}%) scale(${draft.floor.backgroundTransform?.scale ?? 1}) rotate(${draft.floor.backgroundTransform?.rotationDeg ?? 0}deg)`,
                      transformOrigin: "center center",
                    }}
                  />
                </div>
              )}
              <div
                className="relative z-10 grid select-none gap-0.5"
                style={{
                  gridTemplateColumns: `repeat(${draft.width}, minmax(22px, 1fr))`,
                }}
              >
              {Array.from({ length: draft.height }, (_, y) =>
                Array.from({ length: draft.width }, (_, x) => {
                  const key = `${x},${y}`;
                  const isWall = wallSet.has(key);
                  const door = doorByCell.get(key);
                  const prop = propByCell.get(key);
                  const elev = elevByCell.get(key);
                  const sp = spawnByCell.get(key);
                  const note = noteByCell.get(key);
                  const isSel = selectedCell === key;

                  const bgClass = isWall
                    ? "bg-[#2a1f18]/90 text-[#7c6552]"
                    : door
                      ? door.state === "secret"
                        ? "bg-purple-900/80 text-purple-100"
                        : door.state === "open"
                          ? "bg-emerald-900/75 text-emerald-100"
                          : "bg-amber-800/85 text-amber-100"
                      : elev
                        ? elev.kind === "ramp"
                          ? "bg-yellow-900/70 text-yellow-100"
                          : elev.kind === "stairs"
                            ? "bg-amber-700/75 text-amber-100"
                            : "bg-stone-600/80 text-stone-100"
                        : draft.floor.backgroundUrl
                          ? "bg-[#241b15]/30 text-[#f3e6d0] hover:bg-[#32251d]/55"
                          : "bg-[#241b15] text-[#8f7b65] hover:bg-[#32251d]";

                  const label = isWall
                    ? "■"
                    : door
                      ? door.state === "open"
                        ? "▯"
                        : "🚪"
                      : prop
                        ? getMapPropEntry(prop.kind).glyph
                        : elev
                          ? elev.kind === "stairs"
                            ? "≡"
                            : elev.kind === "ramp"
                              ? "◿"
                              : `${elev.elevationFeet}'`
                          : sp
                            ? sp.kind === "party"
                              ? "H"
                              : sp.kind === "enemy"
                                ? "M"
                                : "N"
                            : note
                              ? "✎"
                              : "";

                  return (
                    <button
                      key={key}
                      type="button"
                      onPointerDown={(e) => {
                        e.preventDefault();
                        paintingRef.current = true;
                        applyToolAt(key, false);
                      }}
                      onPointerEnter={() => {
                        if (paintingRef.current && (tool === "wall" || tool === "erase")) {
                          applyToolAt(key, true);
                        }
                      }}
                      title={`(${x},${y})${prop ? ` · ${prop.label ?? prop.kind}` : ""}${door ? ` · Porta (${door.state})` : ""}${elev ? ` · ${elev.kind} ${elev.elevationFeet}'` : ""}${note ? ` · ${note.text}` : ""}`}
                      className={`relative flex h-6 items-center justify-center rounded text-[10px] font-bold transition ${bgClass} ${
                        isSel ? "ring-2 ring-[#f0c36a]" : ""
                      }`}
                    >
                      {label}
                      {sp && (prop || elev) && (
                        <span
                          className={`absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full ${
                            sp.kind === "party"
                              ? "bg-sky-400"
                              : sp.kind === "enemy"
                                ? "bg-orange-400"
                                : "bg-lime-400"
                          }`}
                        />
                      )}
                    </button>
                  );
                }),
              )}
              </div>
            </div>
          </div>
        )}

        {viewMode !== "2d" && (
          <div className="space-y-2 rounded-2xl border border-[#3a2a1c] bg-[#18110d] p-3">
            <MapPreview3D draft={effectiveDraft} viewerMode={previewRole} />
          </div>
        )}
      </div>

      {/* Inspetor de célula selecionada (Prop ou Porta) */}
      {(selectedProp || selectedDoor) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#d4a054]/40 bg-[#221812] p-3 text-xs">
          {selectedProp && (
            <div className="flex flex-wrap items-center gap-3">
              <strong className="text-[#f0c36a]">
                Objeto ({selectedProp.cell}): {selectedProp.label ?? selectedProp.kind}
              </strong>
              <label className="flex items-center gap-1 text-[#b9a48a]">
                <input
                  type="checkbox"
                  checked={selectedProp.blocksMovement}
                  onChange={(e) =>
                    commitDraft((d) => {
                      const target = d.props.find((p) => p.id === selectedProp.id);
                      if (target) target.blocksMovement = e.target.checked;
                      return d;
                    })
                  }
                  className="accent-[#c45c26]"
                />
                Bloqueia passo
              </label>
              <label className="flex items-center gap-1 text-[#b9a48a]">
                <input
                  type="checkbox"
                  checked={selectedProp.blocksVision}
                  onChange={(e) =>
                    commitDraft((d) => {
                      const target = d.props.find((p) => p.id === selectedProp.id);
                      if (target) target.blocksVision = e.target.checked;
                      return d;
                    })
                  }
                  className="accent-[#c45c26]"
                />
                Bloqueia visão
              </label>
              <button
                type="button"
                onClick={() =>
                  commitDraft((d) => {
                    const target = d.props.find((p) => p.id === selectedProp.id);
                    if (target) target.rotationDeg = (target.rotationDeg + 90) % 360;
                    return d;
                  })
                }
                className="rounded border border-[#3a2a1c] px-2 py-0.5 text-[#e6d7be]"
              >
                Girar 90° ({selectedProp.rotationDeg}°)
              </button>
              <button
                type="button"
                onClick={() =>
                  commitDraft((d) => {
                    d.props = d.props.filter((p) => p.id !== selectedProp.id);
                    return d;
                  })
                }
                className="rounded border border-red-900/60 px-2 py-0.5 text-red-300"
              >
                Remover objeto
              </button>
            </div>
          )}
          {selectedDoor && (
            <div className="flex flex-wrap items-center gap-3">
              <strong className="text-[#f0c36a]">
                Porta ({selectedDoor.cell}) · {selectedDoor.state}
              </strong>
              <button
                type="button"
                onClick={() =>
                  commitDraft((d) => {
                    const target = d.doors.find((dr) => dr.id === selectedDoor.id);
                    if (target) target.orientation = target.orientation === "h" ? "v" : "h";
                    return d;
                  })
                }
                className="rounded border border-[#3a2a1c] px-2 py-0.5 text-[#e6d7be]"
              >
                Girar ({selectedDoor.orientation === "h" ? "Horizontal" : "Vertical"})
              </button>
              <button
                type="button"
                onClick={() =>
                  commitDraft((d) => {
                    d.doors = d.doors.filter((dr) => dr.id !== selectedDoor.id);
                    return d;
                  })
                }
                className="rounded border border-red-900/60 px-2 py-0.5 text-red-300"
              >
                Remover porta
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
