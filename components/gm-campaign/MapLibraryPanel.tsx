"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  MAP_CATEGORY_LABELS,
  mapPortableExportSchema,
  type GmCustomMapDetail,
  type GmCustomMapSummary,
  type GmMapCategory,
  type GmMapFloorStyle,
} from "@/lib/game/gm-campaign/map-draft";
import {
  GM_MAP_PRESETS,
  GM_MAP_PRESET_CATEGORY_LABELS,
} from "@/lib/game/gm-campaign/presets";
import { MapEditor } from "./MapEditor";
import { gmFetch } from "./client-api";

interface MapLibraryPanelProps {
  campaignId: string;
  initialMapId?: string | null;
  onMapsChanged?: () => Promise<void>;
}

export function MapLibraryPanel({
  campaignId,
  initialMapId,
  onMapsChanged,
}: MapLibraryPanelProps) {
  const [maps, setMaps] = useState<GmCustomMapSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingMap, setEditingMap] = useState<GmCustomMapDetail | null>(null);
  const lastOpenedInitialMapIdRef = useRef<string | null>(null);

  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<"all" | GmMapCategory>("all");
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [includeArchived, setIncludeArchived] = useState(false);

  // Form "Novo mapa em branco"
  const [showCreate, setShowCreate] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newCategory, setNewCategory] = useState<GmMapCategory>("dungeon");
  const [newWidth, setNewWidth] = useState(16);
  const [newHeight, setNewHeight] = useState(12);
  const [newFloorStyle, setNewFloorStyle] = useState<GmMapFloorStyle>("stone");

  // Modal/seção "Usar modelo global como cópia"
  const [showPresets, setShowPresets] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const qs = includeArchived ? "?includeArchived=true" : "";
      const list = await gmFetch<GmCustomMapSummary[]>(`/api/mesa/${campaignId}/maps${qs}`);
      setMaps(list);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao carregar biblioteca de mapas.");
    } finally {
      setLoading(false);
    }
  }, [campaignId, includeArchived]);

  useEffect(() => {
    let active = true;
    const qs = includeArchived ? "?includeArchived=true" : "";
    gmFetch<GmCustomMapSummary[]>(`/api/mesa/${campaignId}/maps${qs}`)
      .then((list) => {
        if (!active) return;
        setMaps(list);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Falha ao carregar biblioteca de mapas.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [campaignId, includeArchived]);

  useEffect(() => {
    if (!initialMapId || lastOpenedInitialMapIdRef.current === initialMapId) return;
    let active = true;
    gmFetch<GmCustomMapDetail>(`/api/mesa/${campaignId}/maps/${initialMapId}`)
      .then((detail) => {
        if (!active) return;
        lastOpenedInitialMapIdRef.current = initialMapId;
        setEditingMap(detail);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : "Não foi possível abrir o mapa indicado pelo link.",
        );
      });
    return () => {
      active = false;
    };
  }, [campaignId, initialMapId]);

  async function openEditor(mapId: string) {
    setBusy(true);
    setError(null);
    try {
      const detail = await gmFetch<GmCustomMapDetail>(`/api/mesa/${campaignId}/maps/${mapId}`);
      setEditingMap(detail);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao abrir mapa para edição.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateBlank(e: React.FormEvent) {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const created = await gmFetch<GmCustomMapDetail>(`/api/mesa/${campaignId}/maps`, {
        method: "POST",
        json: {
          mode: "blank",
          title: newTitle.trim(),
          category: newCategory,
          width: newWidth,
          height: newHeight,
          floorStyle: newFloorStyle,
        },
      });
      setNewTitle("");
      setShowCreate(false);
      setEditingMap(created);
      await load();
      await onMapsChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao criar mapa.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCopyPreset(presetId: string, presetName: string) {
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const created = await gmFetch<GmCustomMapDetail>(`/api/mesa/${campaignId}/maps`, {
        method: "POST",
        json: {
          mode: "from_preset",
          sourcePresetId: presetId,
          title: `${presetName} (Cópia)`,
        },
      });
      setShowPresets(false);
      setEditingMap(created);
      await load();
      await onMapsChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao copiar modelo.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDuplicate(map: GmCustomMapSummary) {
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      await gmFetch<GmCustomMapDetail>(`/api/mesa/${campaignId}/maps/${map.id}`, {
        method: "POST",
        json: { action: "duplicate", title: `${map.title} (Cópia)` },
      });
      setFeedback(`Cópia independente de "${map.title}" criada.`);
      await load();
      await onMapsChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao duplicar mapa.");
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleFavorite(map: GmCustomMapSummary) {
    try {
      await gmFetch(`/api/mesa/${campaignId}/maps/${map.id}`, {
        method: "PATCH",
        json: { favorite: !map.favorite, expectedRevision: map.revision },
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao favoritar mapa.");
    }
  }

  async function handleArchiveOrRestore(map: GmCustomMapSummary) {
    setBusy(true);
    setError(null);
    try {
      if (map.archivedAt) {
        await gmFetch(`/api/mesa/${campaignId}/maps/${map.id}`, {
          method: "POST",
          json: { action: "restore" },
        });
      } else {
        await gmFetch(`/api/mesa/${campaignId}/maps/${map.id}`, { method: "DELETE" });
      }
      await load();
      await onMapsChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao atualizar mapa.");
    } finally {
      setBusy(false);
    }
  }

  async function handleImportJsonFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError(null);
    setFeedback(null);
    try {
      const raw = JSON.parse(await file.text()) as unknown;
      const parsed = mapPortableExportSchema.safeParse(raw);
      if (!parsed.success) {
        throw new Error("Arquivo JSON de mapa inválido ou incompatível (esperado schemaVersion: 1).");
      }
      const created = await gmFetch<GmCustomMapDetail>(`/api/mesa/${campaignId}/maps`, {
        method: "POST",
        json: {
          mode: "import_json",
          title: parsed.data.draft.title,
          category: parsed.data.category,
          description: parsed.data.description,
          tags: parsed.data.tags,
          draft: parsed.data.draft,
        },
      });
      setEditingMap(created);
      await load();
      await onMapsChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao importar JSON do mapa.");
    } finally {
      setBusy(false);
      e.target.value = "";
    }
  }

  if (editingMap) {
    return (
      <MapEditor
        campaignId={campaignId}
        initialMap={editingMap}
        onBack={() => {
          setEditingMap(null);
          void load();
        }}
        onSaved={async () => {
          await load();
          await onMapsChanged?.();
        }}
      />
    );
  }

  const q = search.trim().toLowerCase();
  const filtered = maps.filter((m) => {
    if (categoryFilter !== "all" && m.category !== categoryFilter) return false;
    if (favoritesOnly && !m.favorite) return false;
    if (q && !m.title.toLowerCase().includes(q) && !m.description.toLowerCase().includes(q)) {
      return false;
    }
    return true;
  });

  if (loading) {
    return <p className="text-xs text-[#b9a48a]">Carregando biblioteca de mapas...</p>;
  }

  return (
    <div className="space-y-5">
      {/* Cabeçalho e ações de criação */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[#f0c36a]">Mapas da Campanha</h2>
          <p className="text-xs text-[#8f7b65]">
            Crie mapas em branco com paredes, portas, objetos 3D KayKit e altura, copie modelos
            globais de forma independente ou importe/exporte JSON. Imagens de fundo via Cloudflare R2
            entram na Onda C2.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => {
              setShowCreate((v) => !v);
              setShowPresets(false);
            }}
            className="rounded-lg bg-[#c45c26] px-3.5 py-1.5 font-semibold text-white hover:bg-[#d9692f]"
          >
            + Novo mapa em branco
          </button>
          <button
            type="button"
            onClick={() => {
              setShowPresets((v) => !v);
              setShowCreate(false);
            }}
            className="rounded-lg border border-[#d4a054]/60 px-3 py-1.5 font-medium text-[#f0c36a] hover:bg-[#d4a054]/10"
          >
            Usar modelo como cópia
          </button>
          <label className="cursor-pointer rounded-lg border border-[#3a2a1c] px-3 py-1.5 text-[#b9a48a] hover:border-[#d4a054] hover:text-[#f0c36a]">
            Importar JSON
            <input
              type="file"
              accept=".json"
              onChange={(e) => void handleImportJsonFile(e)}
              className="hidden"
            />
          </label>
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

      {/* Formulário: Novo mapa em branco */}
      {showCreate && (
        <form
          onSubmit={handleCreateBlank}
          className="space-y-3 rounded-2xl border border-[#d4a054]/50 bg-[#221812] p-5 text-xs"
        >
          <h3 className="text-sm font-semibold text-[#f0c36a]">Novo mapa tático em branco</h3>
          <div className="grid gap-3 sm:grid-cols-4">
            <label className="flex flex-col gap-1 text-[#b9a48a] sm:col-span-2">
              Nome do mapa *
              <input
                required
                minLength={2}
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Ex.: Masmorra das Três Salas"
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-3 py-1.5 text-[#f3e6d0]"
              />
            </label>
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Categoria
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as GmMapCategory)}
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-[#f3e6d0]"
              >
                {Object.entries(MAP_CATEGORY_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[#b9a48a]">
              Piso inicial
              <select
                value={newFloorStyle}
                onChange={(e) => setNewFloorStyle(e.target.value as GmMapFloorStyle)}
                className="rounded-lg border border-[#3a2a1c] bg-[#140f0c] px-2.5 py-1.5 text-[#f3e6d0]"
              >
                <option value="stone">Pedra</option>
                <option value="slate">Ardósia / Cripta</option>
                <option value="earth">Terra / Mina</option>
                <option value="wood">Tabuado</option>
                <option value="grass">Grama / Floresta</option>
                <option value="sand">Areia / Arena</option>
              </select>
            </label>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-[#b9a48a]">
              <span>Dimensões:</span>
              <input
                type="number"
                min={6}
                max={40}
                value={newWidth}
                onChange={(e) => setNewWidth(Math.max(6, Math.min(40, Number(e.target.value) || 16)))}
                className="w-16 rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-[#f3e6d0]"
              />
              <span>×</span>
              <input
                type="number"
                min={6}
                max={40}
                value={newHeight}
                onChange={(e) => setNewHeight(Math.max(6, Math.min(40, Number(e.target.value) || 12)))}
                className="w-16 rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-[#f3e6d0]"
              />
              <span className="text-[#8f7b65]">(1,5 m por célula)</span>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="rounded-lg border border-[#3a2a1c] px-3 py-1.5 text-[#b9a48a]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-[#c45c26] px-4 py-1.5 font-semibold text-white hover:bg-[#d9692f] disabled:opacity-50"
              >
                Criar e abrir editor
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Biblioteca global de modelos para cópia independente */}
      {showPresets && (
        <div className="space-y-3 rounded-2xl border border-[#d4a054]/50 bg-[#221812] p-5 text-xs">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-[#f0c36a]">
                Biblioteca Global de Modelos (cópia independente)
              </h3>
              <p className="text-[11px] text-[#8f7b65]">
                Cada cópia pertence somente à sua campanha e nunca altera o cenário oficial.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowPresets(false)}
              className="text-[#8f7b65] hover:text-white"
            >
              ✕
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {GM_MAP_PRESETS.map((preset) => (
              <div
                key={preset.id}
                className="flex flex-col justify-between gap-2 rounded-xl border border-[#3a2a1c] bg-[#18110d] p-3"
              >
                <div className="space-y-1">
                  <span className="text-[10px] uppercase tracking-wider text-[#d4a054]">
                    {GM_MAP_PRESET_CATEGORY_LABELS[preset.category]}
                  </span>
                  <p className="font-semibold text-[#f3e6d0]">{preset.name}</p>
                  <p className="text-[11px] text-[#8f7b65]">{preset.description}</p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleCopyPreset(preset.id, preset.name)}
                  className="rounded-lg border border-[#d4a054]/60 px-2.5 py-1.5 text-[11px] font-medium text-[#f0c36a] hover:bg-[#d4a054]/10 disabled:opacity-50"
                >
                  Copiar para minha campanha →
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filtros da biblioteca própria */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar nos meus mapas..."
          className="w-52 rounded-lg border border-[#3a2a1c] bg-[#16100c] px-2.5 py-1.5 text-[#f3e6d0]"
        />
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as "all" | GmMapCategory)}
          className="rounded-lg border border-[#3a2a1c] bg-[#16100c] px-2.5 py-1.5 text-[#f3e6d0]"
        >
          <option value="all">Todas as categorias</option>
          {Object.entries(MAP_CATEGORY_LABELS).map(([k, lbl]) => (
            <option key={k} value={k}>
              {lbl}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-1.5 text-[#b9a48a]">
          <input
            type="checkbox"
            checked={favoritesOnly}
            onChange={(e) => setFavoritesOnly(e.target.checked)}
            className="accent-[#c45c26]"
          />
          Favoritos
        </label>
        <label className="flex items-center gap-1.5 text-[#b9a48a]">
          <input
            type="checkbox"
            checked={includeArchived}
            onChange={(e) => setIncludeArchived(e.target.checked)}
            className="accent-[#c45c26]"
          />
          Arquivados
        </label>
      </div>

      {/* Grid de mapas próprios com thumbnails SVG */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#3a2a1c] bg-[#1b130f] p-8 text-center text-xs text-[#b9a48a]">
          Nenhum mapa próprio nesta campanha ainda. Clique em{" "}
          <strong>+ Novo mapa em branco</strong> ou copie um modelo global para começar.
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((m) => (
            <article
              key={m.id}
              className={`flex flex-col justify-between overflow-hidden rounded-2xl border ${
                m.archivedAt
                  ? "border-stone-800 bg-[#16100c]/60 opacity-70"
                  : "border-[#3a2a1c] bg-[#221812]"
              }`}
            >
              {/* Thumbnail SVG determinística */}
              <div className="relative h-36 w-full overflow-hidden border-b border-[#3a2a1c] bg-[#140f0c]">
                {m.thumbnailSvg ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={`data:image/svg+xml;utf8,${encodeURIComponent(m.thumbnailSvg)}`}
                    alt={`Prévia do mapa ${m.title}`}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full items-center justify-center text-xs text-[#8f7b65]">
                    Sem prévia
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => void handleToggleFavorite(m)}
                  title={m.favorite ? "Remover favorito" : "Favoritar mapa"}
                  className="absolute right-2 top-2 rounded-full bg-black/70 px-2 py-0.5 text-xs text-[#f0c36a]"
                >
                  {m.favorite ? "★" : "☆"}
                </button>
                <span className="absolute bottom-2 left-2 rounded bg-black/75 px-2 py-0.5 text-[10px] text-[#e6d7be]">
                  {m.width}×{m.height}
                  {m.hasVerticality ? " · 3D" : ""}
                </span>
              </div>

              <div className="flex flex-1 flex-col justify-between gap-3 p-4 text-xs">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded bg-[#3a2a1c] px-1.5 py-0.5 text-[10px] text-[#f0c36a]">
                      {MAP_CATEGORY_LABELS[m.category]}
                    </span>
                    <span className="text-[10px] text-[#8f7b65]">
                      {m.latestRevisionNumber > 0
                        ? `Publicado v${m.latestRevisionNumber}`
                        : "Rascunho"}
                    </span>
                  </div>
                  <h3 className="text-sm font-semibold text-[#f3e6d0]">{m.title}</h3>
                  {m.description && (
                    <p className="line-clamp-2 text-[11px] text-[#8f7b65]">{m.description}</p>
                  )}
                </div>

                <div className="flex flex-wrap gap-1.5 border-t border-[#3a2a1c] pt-2.5 text-[11px]">
                  {!m.archivedAt && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void openEditor(m.id)}
                      className="rounded-lg bg-[#c45c26] px-3 py-1 font-medium text-white hover:bg-[#d9692f]"
                    >
                      Editar
                    </button>
                  )}
                  {!m.archivedAt && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDuplicate(m)}
                      className="rounded-lg border border-[#3a2a1c] px-2.5 py-1 text-[#b9a48a] hover:text-[#f0c36a]"
                    >
                      Duplicar
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleArchiveOrRestore(m)}
                    className="rounded-lg border border-[#3a2a1c] px-2.5 py-1 text-[#b9a48a] hover:text-red-300"
                  >
                    {m.archivedAt ? "Restaurar" : "Arquivar"}
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
