"use client";

import {
  DEFAULT_BLANK_GRID_HEIGHT,
  DEFAULT_BLANK_GRID_WIDTH,
  MAX_BLANK_MAP_DIMENSION,
  MIN_BLANK_MAP_DIMENSION,
} from "@/lib/game/gm-campaign/map-ref";
import {
  GM_MAP_PRESETS,
  GM_MAP_PRESET_CATEGORY_LABELS,
  type GmMapPreset,
} from "@/lib/game/gm-campaign/presets";
import type { GmMapRef } from "@/lib/game/gm-campaign/types";

export interface CustomMapPickerOption {
  id: string;
  title: string;
  width: number;
  height: number;
  latestRevisionId: string | null;
  latestRevisionNumber: number;
}

interface MapRefPickerProps {
  value: GmMapRef;
  onChange: (next: GmMapRef) => void;
  customMaps?: CustomMapPickerOption[];
  allowTheater?: boolean;
  disabled?: boolean;
  compact?: boolean;
  label?: string;
}

const CATEGORY_ORDER: GmMapPreset["category"][] = [
  "camp",
  "vertical",
  "arena",
  "valdoria",
];

function encodeSelectValue(ref: GmMapRef): string {
  if (ref.kind === "blank") {
    return ref.mode === "theater" ? "__blank_theater__" : "__blank_grid__";
  }
  if (ref.kind === "preset") {
    return `preset:${ref.presetId}`;
  }
  return `custom:${ref.mapId}`;
}

export function MapRefPicker({
  value,
  onChange,
  customMaps = [],
  allowTheater = false,
  disabled = false,
  compact = false,
  label,
}: MapRefPickerProps) {
  const selectValue = encodeSelectValue(value);
  const publishedCustomMaps = customMaps.filter((m) => m.latestRevisionId !== null);
  const selectedCustomKnown =
    value.kind === "custom" && publishedCustomMaps.some((m) => m.id === value.mapId);
  const blankWidth =
    value.kind === "blank" && value.mode === "grid"
      ? (value.width ?? DEFAULT_BLANK_GRID_WIDTH)
      : DEFAULT_BLANK_GRID_WIDTH;
  const blankHeight =
    value.kind === "blank" && value.mode === "grid"
      ? (value.height ?? DEFAULT_BLANK_GRID_HEIGHT)
      : DEFAULT_BLANK_GRID_HEIGHT;

  function handleSelect(raw: string) {
    if (raw === "__blank_theater__") {
      onChange({
        kind: "blank",
        mode: "theater",
        title: "Espaço livre (sem mapa)",
      });
      return;
    }
    if (raw === "__blank_grid__") {
      onChange({
        kind: "blank",
        mode: "grid",
        width: blankWidth,
        height: blankHeight,
      });
      return;
    }
    if (raw.startsWith("custom:")) {
      const mapId = raw.slice("custom:".length);
      const found = publishedCustomMaps.find((m) => m.id === mapId);
      if (found && found.latestRevisionId) {
        onChange({
          kind: "custom",
          mapId: found.id,
          revisionId: found.latestRevisionId,
        });
      }
      return;
    }
    if (raw.startsWith("preset:")) {
      onChange({
        kind: "preset",
        presetId: raw.slice("preset:".length),
      });
    }
  }

  function clampDim(raw: number): number {
    if (!Number.isFinite(raw)) return DEFAULT_BLANK_GRID_WIDTH;
    return Math.max(
      MIN_BLANK_MAP_DIMENSION,
      Math.min(MAX_BLANK_MAP_DIMENSION, Math.round(raw)),
    );
  }

  return (
    <div className="space-y-2">
      <label className="flex flex-col gap-1 text-xs text-[#b9a48a]">
        {label && <span>{label}</span>}
        <select
          value={selectValue}
          disabled={disabled}
          onChange={(e) => handleSelect(e.target.value)}
          className={`w-full min-w-0 max-w-full rounded-lg border border-[#3a2a1c] bg-[#140f0c] text-[#f3e6d0] ${
            compact ? "px-2 py-1.5 text-xs" : "px-2.5 py-2 text-xs sm:text-sm"
          }`}
        >
          <optgroup label="Começar do zero">
            {allowTheater && (
              <option value="__blank_theater__">
                Espaço livre (sem mapa / interpretação)
              </option>
            )}
            <option value="__blank_grid__">
              Quadro tático vazio ({blankWidth}×{blankHeight})
            </option>
          </optgroup>

          {(publishedCustomMaps.length > 0 || (value.kind === "custom" && !selectedCustomKnown)) && (
            <optgroup label="Mapas desta campanha (publicados)">
              {publishedCustomMaps.map((m) => (
                <option key={m.id} value={`custom:${m.id}`}>
                  ★ {m.title} ({m.width}×{m.height} · v{m.latestRevisionNumber})
                </option>
              ))}
              {value.kind === "custom" && !selectedCustomKnown && (
                <option value={`custom:${value.mapId}`}>
                  Mapa customizado ({value.mapId.slice(0, 8)})
                </option>
              )}
            </optgroup>
          )}

          {CATEGORY_ORDER.map((category) => {
            const items = GM_MAP_PRESETS.filter((p) => p.category === category);
            if (items.length === 0) return null;
            return (
              <optgroup
                key={category}
                label={`Modelos opcionais · ${GM_MAP_PRESET_CATEGORY_LABELS[category]}`}
              >
                {items.map((preset) => (
                  <option key={preset.id} value={`preset:${preset.id}`}>
                    {preset.hasVerticality ? "⛰ " : ""}
                    {preset.name}
                  </option>
                ))}
              </optgroup>
            );
          })}
        </select>
      </label>

      {value.kind === "blank" && value.mode === "grid" && (
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#b9a48a]">
          <label className="flex items-center gap-1.5">
            <span>Largura:</span>
            <input
              type="number"
              min={MIN_BLANK_MAP_DIMENSION}
              max={MAX_BLANK_MAP_DIMENSION}
              disabled={disabled}
              value={blankWidth}
              onChange={(e) =>
                onChange({
                  ...value,
                  width: clampDim(Number(e.target.value)),
                })
              }
              className="w-16 rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-xs text-[#f3e6d0]"
            />
          </label>
          <span>×</span>
          <label className="flex items-center gap-1.5">
            <span>Altura:</span>
            <input
              type="number"
              min={MIN_BLANK_MAP_DIMENSION}
              max={MAX_BLANK_MAP_DIMENSION}
              disabled={disabled}
              value={blankHeight}
              onChange={(e) =>
                onChange({
                  ...value,
                  height: clampDim(Number(e.target.value)),
                })
              }
              className="w-16 rounded border border-[#3a2a1c] bg-[#140f0c] px-2 py-1 text-xs text-[#f3e6d0]"
            />
          </label>
          <span className="text-[#8f7b65]">(1,5 m por célula)</span>
        </div>
      )}
    </div>
  );
}
