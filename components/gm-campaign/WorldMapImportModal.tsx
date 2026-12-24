"use client";

import { useState } from "react";
import type { GmLocationKind } from "@/lib/game/gm-campaign/organizer";
import {
  WORLD_MAP_PIN_STYLE_META,
  type GmWorldMapPinStyle,
  type WorldMapImportPreviewItem,
  type WorldMapImportPreviewResult,
} from "@/lib/game/gm-campaign/world-map";
import { gmFetch } from "./client-api";

interface EditableImportItem extends WorldMapImportPreviewItem {
  resolution: "create_and_pin" | "link_existing_and_pin" | "skip";
}

interface WorldMapImportModalProps {
  campaignId: string;
  worldMapId: string;
  onClose: () => void;
  onImported: (summary: string) => Promise<void>;
}

const LOCATION_KIND_OPTIONS: Array<{ value: GmLocationKind; label: string }> = [
  { value: "region", label: "Região" },
  { value: "settlement", label: "Cidade / Vilarejo" },
  { value: "dungeon", label: "Ruínas / Masmorra" },
  { value: "landmark", label: "Marco / Ponto" },
  { value: "faction-hq", label: "Sede de Facção" },
  { value: "other", label: "Outro" },
];

const MATCH_BADGE: Record<WorldMapImportPreviewItem["matchStatus"], { label: string; cls: string }> =
  {
    new: {
      label: "Novo local",
      cls: "border-emerald-700/60 bg-emerald-950/40 text-emerald-200",
    },
    existing_location: {
      label: "Já existe na campanha",
      cls: "border-sky-700/60 bg-sky-950/40 text-sky-200",
    },
    possible_duplicate: {
      label: "Possível duplicata",
      cls: "border-amber-600/60 bg-amber-950/40 text-amber-200",
    },
  };

function parseCustomLines(raw: string): Array<{
  tempId: string;
  name: string;
  kind: GmLocationKind;
  pinStyle: GmWorldMapPinStyle;
  x: number;
  y: number;
}> {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith("#"));

  return lines.slice(0, 60).map((line, index) => {
    const parts = line.split("|").map((p) => p.trim());
    const name = parts[0] || `Local ${index + 1}`;
    const kindRaw = (parts[1] || "settlement").toLowerCase();
    const kind: GmLocationKind =
      kindRaw === "region" ||
      kindRaw === "settlement" ||
      kindRaw === "dungeon" ||
      kindRaw === "landmark" ||
      kindRaw === "faction-hq" ||
      kindRaw === "other"
        ? kindRaw
        : "settlement";
    const xRaw = Number(parts[2]);
    const yRaw = Number(parts[3]);
    const x = Number.isFinite(xRaw) && xRaw >= 0 && xRaw <= 1 ? xRaw : 0.5;
    const y = Number.isFinite(yRaw) && yRaw >= 0 && yRaw <= 1 ? yRaw : 0.5;
    const pinStyle: GmWorldMapPinStyle =
      kind === "region"
        ? "region"
        : kind === "dungeon"
          ? "ruin"
          : kind === "landmark"
            ? "landmark"
            : "city";
    return {
      tempId: `custom-${index + 1}`,
      name: name.slice(0, 100),
      kind,
      pinStyle,
      x,
      y,
    };
  });
}

export function WorldMapImportModal({
  campaignId,
  worldMapId,
  onClose,
  onImported,
}: WorldMapImportModalProps) {
  const [sourceMode, setSourceMode] = useState<"custom" | "elathar-initial-18">("custom");
  const [customText, setCustomText] = useState("");
  const [preview, setPreview] = useState<WorldMapImportPreviewResult | null>(null);
  const [items, setItems] = useState<EditableImportItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleGeneratePreview(preset?: "elathar-initial-18") {
    setBusy(true);
    setError(null);
    try {
      const payload =
        preset === "elathar-initial-18"
          ? { mode: "preview" as const, worldMapId, preset }
          : {
              mode: "preview" as const,
              worldMapId,
              items: parseCustomLines(customText),
            };
      if (!preset && (!payload.items || payload.items.length === 0)) {
        setError("Informe ao menos uma linha no formato: Nome | tipo | x | y");
        setBusy(false);
        return;
      }

      const res = await gmFetch<{ mode: "preview"; preview: WorldMapImportPreviewResult }>(
        `/api/mesa/${campaignId}/world-map/import-locations`,
        {
          method: "POST",
          json: payload,
        },
      );
      setPreview(res.preview);
      setItems(
        res.preview.items.map((item) => ({
          ...item,
          resolution: item.suggestedResolution,
        })),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao gerar prévia de importação.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCommit() {
    if (items.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const res = await gmFetch<{
        mode: "commit";
        createdLocationsCount: number;
        linkedLocationsCount: number;
        createdPinsCount: number;
        skippedCount: number;
      }>(`/api/mesa/${campaignId}/world-map/import-locations`, {
        method: "POST",
        json: {
          mode: "commit",
          worldMapId,
          items: items.map((item) => ({
            tempId: item.tempId,
            name: item.name.trim(),
            kind: item.kind,
            pinStyle: item.pinStyle,
            x: item.x,
            y: item.y,
            notes: item.notes,
            resolution: item.resolution,
            existingLocationId: item.existingLocationId,
          })),
        },
      });
      await onImported(
        `Importação em rascunho concluída: ${res.createdPinsCount} ponto(s) adicionado(s) (${res.createdLocationsCount} novos locais, ${res.linkedLocationsCount} vinculados, ${res.skippedCount} ignorados).`,
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao importar locais em rascunho.");
    } finally {
      setBusy(false);
    }
  }

  function updateItem(index: number, patch: Partial<EditableImportItem>) {
    setItems((prev) => prev.map((it, i) => (i === index ? { ...it, ...patch } : it)));
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Importar locais em rascunho para o mapa-múndi"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div className="flex max-h-[90dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#d4a054]/45 bg-[#1b130e] text-[#f3e6d0] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#3a2a1c] px-5 py-3.5">
          <div>
            <h2 className="text-base font-semibold text-[#f0c36a]">
              Importar locais em rascunho (com revisão de duplicatas)
            </h2>
            <p className="text-xs text-[#b9a48a]">
              Nada é publicado para jogadores automaticamente. Todos os pontos entram como{" "}
              <strong className="text-purple-200">Só Mestre</strong> e{" "}
              <strong className="text-amber-200">Revisar âncora</strong>.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar importador"
            className="rounded-lg border border-[#3a2a1c] px-2.5 py-1 text-xs text-[#b9a48a] hover:text-white"
          >
            ✕
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {error && (
            <div className="rounded-xl border border-red-700/60 bg-red-950/40 px-3.5 py-2.5 text-red-200">
              {error}
            </div>
          )}

          {!preview ? (
            <div className="space-y-4">
              <div className="inline-flex rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-1">
                <button
                  type="button"
                  onClick={() => setSourceMode("custom")}
                  className={`rounded-lg px-3 py-1.5 font-medium ${
                    sourceMode === "custom" ? "bg-[#c45c26] text-white" : "text-[#b9a48a]"
                  }`}
                >
                  Lista personalizada
                </button>
                <button
                  type="button"
                  onClick={() => setSourceMode("elathar-initial-18")}
                  className={`rounded-lg px-3 py-1.5 font-medium ${
                    sourceMode === "elathar-initial-18"
                      ? "bg-[#c45c26] text-white"
                      : "text-[#b9a48a]"
                  }`}
                >
                  Referência opcional: 18 locais de Elathar
                </button>
              </div>

              {sourceMode === "custom" ? (
                <div className="space-y-2">
                  <label className="block text-[#d6c3a9]">
                    Um local por linha no formato{" "}
                    <code className="rounded bg-[#140f0c] px-1.5 py-0.5 text-[#f0c36a]">
                      Nome | tipo | x | y
                    </code>{" "}
                    (tipo e coordenadas são opcionais):
                  </label>
                  <textarea
                    rows={8}
                    value={customText}
                    onChange={(e) => setCustomText(e.target.value)}
                    placeholder={
                      "Cidadela da Aurora | settlement | 0.25 | 0.35\nBosque Nebuloso | region | 0.62 | 0.48\nRuínas do Sino | dungeon | 0.78 | 0.22"
                    }
                    className="w-full rounded-xl border border-[#3a2a1c] bg-[#120d0a] p-3 font-mono text-xs text-[#f3e6d0]"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleGeneratePreview()}
                    className="rounded-lg bg-[#c45c26] px-4 py-2 font-semibold text-white hover:bg-[#d9692f] disabled:opacity-50"
                  >
                    {busy ? "Analisando duplicatas..." : "Gerar prévia"}
                  </button>
                </div>
              ) : (
                <div className="space-y-3 rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-4">
                  <p className="text-[#d6c3a9]">
                    Gera uma prévia revisável dos <strong>18 locais transcritos de Elathar</strong>{" "}
                    (Pedravale, Thalenor, Tiraan, Lotharan, Pântano de Neruun, Tir Na’khor, entre
                    outros) apenas para esta campanha.
                  </p>
                  <p className="text-[11px] text-amber-200/90">
                    As coordenadas vêm do mapa legado e são aproximadas: após importar em rascunho,
                    arraste cada marcador para a posição exata sobre a nova arte antes de publicar.
                  </p>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleGeneratePreview("elathar-initial-18")}
                    className="rounded-lg bg-[#c45c26] px-4 py-2 font-semibold text-white hover:bg-[#d9692f] disabled:opacity-50"
                  >
                    {busy ? "Verificando locais existentes..." : "Pré-visualizar 18 locais em rascunho"}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#3a2a1c] bg-[#140f0c] px-3.5 py-2.5">
                <div className="flex flex-wrap gap-3 text-[11px]">
                  <span>
                    Total: <strong>{preview.summary.total}</strong>
                  </span>
                  <span className="text-emerald-300">
                    Novos: <strong>{preview.summary.newLocations}</strong>
                  </span>
                  <span className="text-sky-300">
                    Já existentes: <strong>{preview.summary.existingMatches}</strong>
                  </span>
                  <span className="text-amber-300">
                    Possíveis duplicatas: <strong>{preview.summary.possibleDuplicates}</strong>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPreview(null);
                    setItems([]);
                  }}
                  className="text-[11px] text-[#d4a054] hover:underline"
                >
                  ← Voltar à seleção
                </button>
              </div>

              <div className="space-y-2">
                {items.map((item, idx) => {
                  const badge = MATCH_BADGE[item.matchStatus];
                  return (
                    <div
                      key={item.tempId}
                      className="grid gap-2 rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-3 md:grid-cols-12 md:items-center"
                    >
                      <div className="space-y-1 md:col-span-4">
                        <input
                          value={item.name}
                          onChange={(e) => updateItem(idx, { name: e.target.value })}
                          aria-label={`Nome do local ${idx + 1}`}
                          className="w-full rounded-lg border border-[#3a2a1c] bg-[#1d140f] px-2.5 py-1 text-xs text-[#f3e6d0]"
                        />
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] ${badge.cls}`}
                          >
                            {badge.label}
                          </span>
                          {item.existingLocationName && (
                            <span className="text-[10px] text-[#b9a48a]">
                              Ref.: {item.existingLocationName}
                            </span>
                          )}
                          {item.alreadyPinnedOnMap && (
                            <span className="rounded-full bg-stone-800 px-2 py-0.5 text-[10px] text-stone-300">
                              Já marcado
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5 md:col-span-3">
                        <select
                          value={item.kind}
                          onChange={(e) =>
                            updateItem(idx, { kind: e.target.value as GmLocationKind })
                          }
                          aria-label={`Tipo de ${item.name}`}
                          className="rounded-lg border border-[#3a2a1c] bg-[#1d140f] px-2 py-1 text-[11px] text-[#f3e6d0]"
                        >
                          {LOCATION_KIND_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                        <select
                          value={item.pinStyle}
                          onChange={(e) =>
                            updateItem(idx, { pinStyle: e.target.value as GmWorldMapPinStyle })
                          }
                          aria-label={`Ícone de ${item.name}`}
                          className="rounded-lg border border-[#3a2a1c] bg-[#1d140f] px-2 py-1 text-[11px] text-[#f3e6d0]"
                        >
                          {Object.entries(WORLD_MAP_PIN_STYLE_META).map(([k, meta]) => (
                            <option key={k} value={k}>
                              {meta.shortGlyph} {meta.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5 md:col-span-2">
                        <input
                          type="number"
                          step="0.01"
                          min={0}
                          max={1}
                          value={item.x}
                          onChange={(e) =>
                            updateItem(idx, {
                              x: Math.min(1, Math.max(0, Number(e.target.value) || 0)),
                            })
                          }
                          aria-label={`Coordenada X de ${item.name}`}
                          className="rounded-lg border border-[#3a2a1c] bg-[#1d140f] px-2 py-1 font-mono text-[11px] text-[#f3e6d0]"
                        />
                        <input
                          type="number"
                          step="0.01"
                          min={0}
                          max={1}
                          value={item.y}
                          onChange={(e) =>
                            updateItem(idx, {
                              y: Math.min(1, Math.max(0, Number(e.target.value) || 0)),
                            })
                          }
                          aria-label={`Coordenada Y de ${item.name}`}
                          className="rounded-lg border border-[#3a2a1c] bg-[#1d140f] px-2 py-1 font-mono text-[11px] text-[#f3e6d0]"
                        />
                      </div>

                      <div className="md:col-span-3">
                        <select
                          value={item.resolution}
                          onChange={(e) =>
                            updateItem(idx, {
                              resolution: e.target.value as EditableImportItem["resolution"],
                            })
                          }
                          aria-label={`Ação para ${item.name}`}
                          className="w-full rounded-lg border border-[#3a2a1c] bg-[#1d140f] px-2 py-1 text-[11px] text-[#f3e6d0]"
                        >
                          <option value="create_and_pin">Criar rascunho + pin</option>
                          {item.existingLocationId && (
                            <option value="link_existing_and_pin">
                              Vincular existente + pin
                            </option>
                          )}
                          <option value="skip">Ignorar</option>
                        </select>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {preview && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#3a2a1c] bg-[#140f0c] px-5 py-3 text-xs">
            <span className="text-[#b9a48a]">
              Serão importados{" "}
              <strong className="text-[#f0c36a]">
                {items.filter((i) => i.resolution !== "skip").length}
              </strong>{" "}
              de {items.length} pontos em modo rascunho.
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-[#3a2a1c] px-3 py-1.5 text-[#b9a48a]"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={busy || items.every((i) => i.resolution === "skip")}
                onClick={() => void handleCommit()}
                className="rounded-lg bg-[#c45c26] px-4 py-1.5 font-semibold text-white hover:bg-[#d9692f] disabled:opacity-50"
              >
                {busy ? "Importando..." : "Confirmar importação em rascunho"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
