"use client";

import { useMemo, useState } from "react";
import {
  SOUND_CATALOG,
  SOUND_CATEGORIES,
  getAmbientLoops,
  searchSoundCatalog,
  type SoundCatalogEntry,
  type SoundCategoryId,
} from "@/lib/audio/sound-catalog";
import type { Position } from "@/lib/rules/types";

export type SoundFireMode = "perception" | "atmosphere";
export type OriginPresetId = "north" | "west" | "center" | "east" | "custom";

export const ORIGIN_PRESETS: Record<Exclude<OriginPresetId, "custom">, { label: string; pos: Position }> = {
  west: { label: "Oeste", pos: { x: 1, y: 5 } },
  north: { label: "Norte", pos: { x: 7, y: 1 } },
  center: { label: "Centro", pos: { x: 7, y: 5 } },
  east: { label: "Leste", pos: { x: 14, y: 5 } },
};

const SHORT_AMBIENT_LABELS: Record<string, string> = {
  "campfire-loop": "Fogueira",
  "night-forest-loop": "Noite/Mata",
  "dungeon-drip-loop": "Goteira",
  "rain-light-loop": "Chuva fina",
  "storm-wind-loop": "Tempestade",
  "tavern-murmur-loop": "Taverna",
};

export interface SoundboardPanelProps {
  muted?: boolean;
  effectVolume?: number;
  onEffectVolumeChange?: (value: number) => void;
  activeLoops: ReadonlySet<string>;
  ambientVolume: number;
  onToggleLoop: (soundId: string) => void;
  onAmbientVolumeChange: (volume: number) => void;
  onStopAllLoops: () => void;
  fireMode: SoundFireMode;
  onFireModeChange: (mode: SoundFireMode) => void;
  originPreset: OriginPresetId;
  customOrigin: Position;
  pickingOrigin: boolean;
  onSelectOriginPreset: (preset: Exclude<OriginPresetId, "custom">) => void;
  onTogglePickOrigin: () => void;
  onFireSound: (entry: SoundCatalogEntry, delayMs?: number) => void;
}

export function SoundboardPanel({
  muted = false,
  effectVolume = 1,
  onEffectVolumeChange,
  activeLoops,
  ambientVolume,
  onToggleLoop,
  onAmbientVolumeChange,
  onStopAllLoops,
  fireMode,
  onFireModeChange,
  originPreset,
  customOrigin,
  pickingOrigin,
  onSelectOriginPreset,
  onTogglePickOrigin,
  onFireSound,
}: SoundboardPanelProps) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<SoundCategoryId | "favorites" | "all">("favorites");
  const [favorites, setFavorites] = useState<Set<string>>(
    () => new Set(SOUND_CATALOG.filter((item) => item.campFavorite && item.layer !== "ambience").map((i) => i.id)),
  );

  const ambientLoops = useMemo(() => getAmbientLoops(), []);

  const visibleSounds = useMemo(() => {
    // When user types a search query, search across ALL categories so nothing gets hidden!
    const effectiveCategory = query.trim().length > 0 ? "all" : category;
    return searchSoundCatalog(query, effectiveCategory, favorites);
  }, [query, category, favorites]);

  function toggleFavorite(id: string) {
    setFavorites((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <div className="space-y-3">
      {/* 1. Ambient Loops Mixer */}
      <div className="space-y-2 rounded-xl border border-[#3a2a1c] bg-[#1a120e] p-2.5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11px] font-semibold text-[#d4a054]">Atmosfera contínua (loops)</p>
          {activeLoops.size > 0 && (
            <button
              type="button"
              onClick={onStopAllLoops}
              className="text-[10px] text-[#f09b6c] hover:underline"
            >
              Silenciar ({activeLoops.size})
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {ambientLoops.map((loop) => {
            const active = activeLoops.has(loop.id);
            return (
              <button
                key={loop.id}
                type="button"
                disabled={muted || (!active && activeLoops.size >= 3)}
                aria-pressed={active}
                onClick={() => onToggleLoop(loop.id)}
                className={`rounded-full border px-2.5 py-1 text-[10px] font-medium transition disabled:opacity-40 ${
                  active
                    ? "border-[#4b8a5b] bg-[#172b1e] text-[#9de6b1]"
                    : "border-[#3a2a1c] bg-[#140f0c] text-[#b9a48a] hover:border-[#d4a054]/50"
                }`}
              >
                {active ? "● " : ""}
                {SHORT_AMBIENT_LABELS[loop.id] ?? loop.name}
              </button>
            );
          })}
        </div>
        {activeLoops.size > 0 && (
          <div className="flex items-center gap-2 pt-0.5">
            <span className="text-[10px] text-[#8f7b65]">Vol.</span>
            <input
              type="range"
              min={0}
              max={80}
              step={5}
              value={Math.round(ambientVolume * 100)}
              onChange={(e) => onAmbientVolumeChange(Number(e.target.value) / 100)}
              aria-label="Volume da atmosfera"
              className="flex-1 accent-[#4b8a5b]"
            />
            <span className="w-7 text-right text-[10px] text-[#b9a48a]">
              {Math.round(ambientVolume * 100)}%
            </span>
          </div>
        )}
      </div>

      {/* 2. Soundboard Trigger Mode & Stereo Origin */}
      <div className="space-y-2 rounded-xl border border-[#3a2a1c] bg-[#1a120e] p-2.5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11px] font-semibold text-[#d4a054]">
            Catálogo de sons ({SOUND_CATALOG.length - ambientLoops.length})
          </p>
          <div className="inline-flex rounded-lg border border-[#3a2a1c] bg-[#140f0c] p-0.5 text-[10px]">
            <button
              type="button"
              onClick={() => onFireModeChange("perception")}
              className={`rounded-md px-2 py-0.5 font-medium transition ${
                fireMode === "perception"
                  ? "bg-[#c45c26] text-white"
                  : "text-[#b9a48a] hover:text-[#f3e6d0]"
              }`}
              title="Toca o som e abre janela secreta para o jogador reagir com Percebi algo!"
            >
              Estímulo (Ouvir)
            </button>
            <button
              type="button"
              onClick={() => onFireModeChange("atmosphere")}
              className={`rounded-md px-2 py-0.5 font-medium transition ${
                fireMode === "atmosphere"
                  ? "bg-[#3a2a1c] text-[#f3e6d0]"
                  : "text-[#b9a48a] hover:text-[#f3e6d0]"
              }`}
              title="Toca o som apenas para clima/impacto sem abrir janela de percepção"
            >
              Só clima
            </button>
          </div>
        </div>

        {/* Stereo Origin Picker */}
        <div className="flex flex-wrap items-center gap-1">
          <span className="mr-1 text-[10px] text-[#8f7b65]">Origem:</span>
          {(["west", "north", "center", "east"] as const).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => onSelectOriginPreset(key)}
              className={`rounded-md border px-1.5 py-0.5 text-[10px] transition ${
                !pickingOrigin && originPreset === key
                  ? "border-[#d4a054] bg-[#2a1d14] text-[#f3e6d0]"
                  : "border-[#3a2a1c] bg-[#140f0c] text-[#9e8a74] hover:text-[#e6d7be]"
              }`}
            >
              {ORIGIN_PRESETS[key].label}
            </button>
          ))}
          <button
            type="button"
            onClick={onTogglePickOrigin}
            className={`rounded-md border px-1.5 py-0.5 text-[10px] transition ${
              pickingOrigin
                ? "border-[#f0c36a] bg-[#3a2812] text-[#f0c36a]"
                : originPreset === "custom"
                  ? "border-[#d4a054] bg-[#2a1d14] text-[#f3e6d0]"
                  : "border-[#3a2a1c] bg-[#140f0c] text-[#9e8a74] hover:text-[#e6d7be]"
            }`}
            title="Clique em qualquer célula do tabuleiro 3D para definir a origem do som"
          >
            {pickingOrigin
              ? "Clique no mapa…"
              : originPreset === "custom"
                ? `(${customOrigin.x},${customOrigin.y})`
                : "No mapa"}
          </button>
        </div>

        {/* Search Input */}
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar som… correntes, uivo, folhas, rugido"
          aria-label="Buscar som no catálogo"
          className="w-full rounded-lg border border-[#3a2a1c] bg-[#120d0a] px-2.5 py-1.5 text-xs text-[#f3e6d0] placeholder:text-[#7c6a58] focus:border-[#d4a054] focus:outline-none"
        />

        {/* Category Pills */}
        <div className="flex flex-wrap gap-1">
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setCategory("favorites");
            }}
            className={`rounded-full border px-2 py-0.5 text-[10px] font-medium transition ${
              query.trim() === "" && category === "favorites"
                ? "border-[#d4a054] bg-[#2a1d14] text-[#f0c36a]"
                : "border-[#3a2a1c] bg-[#140f0c] text-[#b9a48a] hover:text-[#f3e6d0]"
            }`}
          >
            ★ Fixados ({favorites.size})
          </button>
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setCategory("all");
            }}
            className={`rounded-full border px-2 py-0.5 text-[10px] font-medium transition ${
              query.trim() === "" && category === "all"
                ? "border-[#d4a054] bg-[#2a1d14] text-[#f3e6d0]"
                : "border-[#3a2a1c] bg-[#140f0c] text-[#b9a48a] hover:text-[#f3e6d0]"
            }`}
          >
            Todos
          </button>
          {SOUND_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => {
                setQuery("");
                setCategory(cat.id);
              }}
              className={`rounded-full border px-2 py-0.5 text-[10px] font-medium transition ${
                query.trim() === "" && category === cat.id
                  ? "border-[#d4a054] bg-[#2a1d14] text-[#f3e6d0]"
                  : "border-[#3a2a1c] bg-[#140f0c] text-[#b9a48a] hover:text-[#f3e6d0]"
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        {/* Sound List */}
        <div className="max-h-56 space-y-1.5 overflow-y-auto pr-0.5">
          {visibleSounds.length === 0 ? (
            <p className="py-3 text-center text-[11px] text-[#8f7b65]">
              Nenhum som encontrado para &ldquo;{query}&rdquo;.
            </p>
          ) : (
            visibleSounds.map((sound) => {
              const pinned = favorites.has(sound.id);
              return (
                <div
                  key={sound.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-[#3a2a1c]/80 bg-[#140f0c] px-2.5 py-2 hover:border-[#57402a]"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => toggleFavorite(sound.id)}
                        aria-label={pinned ? `Desafixar ${sound.name}` : `Fixar ${sound.name}`}
                        className={`text-xs leading-none ${
                          pinned ? "text-[#f0c36a]" : "text-[#5c4a3a] hover:text-[#b9a48a]"
                        }`}
                      >
                        {pinned ? "★" : "☆"}
                      </button>
                      <span className="truncate text-[11px] font-semibold text-[#f3e6d0]">
                        {sound.name}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate pl-4 text-[10px] text-[#9e8a74]">
                      {sound.layer === "perception" && sound.defaultListenDc
                        ? `Ouvir CD ${sound.defaultListenDc} · `
                        : "Impacto · "}
                      {sound.gmHint}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onFireSound(sound, 0)}
                      aria-label={`Disparar ${sound.name}`}
                      className="rounded-md bg-[#c45c26] px-2 py-1 text-[10px] font-semibold text-white hover:bg-[#d46b2c]"
                    >
                      ▶
                    </button>
                    <button
                      type="button"
                      onClick={() => onFireSound(sound, 3000)}
                      aria-label={`Disparar ${sound.name} em 3s`}
                      title="Oculta o painel e dispara em 3 segundos para testar como jogador"
                      className="rounded-md border border-[#57402a] bg-[#221812] px-1.5 py-1 text-[10px] text-[#d4a054] hover:border-[#d4a054]"
                    >
                      3s
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {onEffectVolumeChange && (
          <label className="flex items-center gap-2 text-[11px] text-[#d4a054]">
            Efeitos
            <input type="range" min={0} max={100} step={5} aria-label="Volume dos efeitos"
              className="min-w-0 flex-1 accent-[#c45c26]" value={Math.round(effectVolume * 100)}
              onChange={(event) => onEffectVolumeChange(Number(event.target.value) / 100)} />
            {Math.round(effectVolume * 100)}%
          </label>
        )}
      </div>
    </div>
  );
}
