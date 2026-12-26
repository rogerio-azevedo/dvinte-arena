"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  getMusicTrack,
  MUSIC_PRESET_LABELS,
  MUSIC_SESSION_PRESET_IDS,
  type MusicSessionPresetId,
} from "@/lib/audio/music-catalog";
import { DEFAULT_MUSIC_VOLUME } from "@/lib/audio/music-preferences";
import { useDynamicMusic } from "./DynamicMusicProvider";

export interface MusicMixerControlProps {
  variant?: "shell" | "session" | "modal";
  /** Overrides opcionais para uso direto fora/além da superfície registrada. */
  globalMutedByGm?: boolean;
  canControlSessionMute?: boolean;
  sessionPreset?: MusicSessionPresetId;
  sessionActionBusy?: boolean;
  onToggleGlobalMute?: (nextMuted: boolean) => void | Promise<void>;
  onChangeSessionPreset?: (preset: MusicSessionPresetId) => void | Promise<void>;
}

export function MusicMixerControl({
  variant = "shell",
  globalMutedByGm: globalMutedProp,
  canControlSessionMute: canControlProp,
  sessionPreset: sessionPresetProp,
  sessionActionBusy: busyProp,
  onToggleGlobalMute: onToggleGlobalMuteProp,
  onChangeSessionPreset: onChangeSessionPresetProp,
}: MusicMixerControlProps) {
  const {
    engineState,
    localPrefs,
    setLocalVolume,
    setLocalMuted,
    toggleLocalMuted,
    unlock,
    activeSurface,
  } = useDynamicMusic();

  const [open, setOpen] = useState(false);
  const [popoverStyle, setPopoverStyle] = useState<{ top: number; right: number }>({
    top: 48,
    right: 8,
  });

  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const dialogId = useId();

  const globalMuted =
    globalMutedProp ?? activeSurface?.globalMutedByGm ?? engineState.globalMutedByGm;
  const canControlSessionMute =
    canControlProp ?? Boolean(activeSurface?.canControlSessionMute);
  const sessionPreset =
    sessionPresetProp ?? activeSurface?.sessionPreset ?? "auto";
  const sessionBusy =
    busyProp ?? Boolean(activeSurface?.sessionActionBusy);
  const onToggleGlobalMute =
    onToggleGlobalMuteProp ?? activeSurface?.onToggleGlobalMute;
  const onChangeSessionPreset =
    onChangeSessionPresetProp ?? activeSurface?.onChangeSessionPreset;

  const volumePct = Math.round(localPrefs.volume * 100);
  const locallyOff = localPrefs.muted || volumePct === 0;
  const desiredTrack = engineState.desiredTrackId
    ? getMusicTrack(engineState.desiredTrackId)
    : null;

  const updatePopoverPosition = () => {
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect || typeof window === "undefined") return;
    const margin = 8;
    const popoverWidth = Math.min(288, Math.max(200, window.innerWidth - margin * 2));
    const maxRight = Math.max(margin, window.innerWidth - popoverWidth - margin);
    const idealRight = Math.round(window.innerWidth - rect.right);
    const right = Math.min(Math.max(margin, idealRight), maxRight);
    const top = Math.min(
      Math.max(margin, Math.round(rect.bottom + 6)),
      Math.max(margin, window.innerHeight - 280),
    );
    setPopoverStyle({ top, right });
  };

  useEffect(() => {
    if (!open) return;
    updatePopoverPosition();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    const onPointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (
        popoverRef.current?.contains(target) ||
        buttonRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const onResize = () => updatePopoverPosition();

    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown, { passive: true });
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
      window.removeEventListener("resize", onResize);
    };
  }, [open]);

  const triggerBaseClass =
    variant === "shell"
      ? "shrink-0 rounded-full px-2.5 py-1 text-xs sm:px-3 phone:h-9 phone:px-2 phone:text-[11px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054]"
      : variant === "modal"
        ? "shrink-0 rounded-lg border px-2.5 py-1 text-[11px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054]"
        : "shrink-0 rounded border px-2 py-1 text-[11px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054]";

  const triggerToneClass = globalMuted
    ? variant === "shell"
      ? "border border-amber-500/60 bg-amber-950/70 text-amber-200"
      : "border-amber-500/60 bg-amber-950/60 text-amber-200"
    : locallyOff
      ? variant === "shell"
        ? "bg-[#2a1f16] text-[#9e8a74]"
        : "border-[#3a2a1c] text-[#8f7b65] hover:text-[#f0c36a]"
      : variant === "shell"
        ? "bg-[#3a2a1c] text-[#f3e6d0]"
        : "border-[#3a2a1c] text-[#e6d7be] hover:border-[#d4a054]/60 hover:text-[#f0c36a]";

  const compactLabel = globalMuted
    ? "Mestre"
    : locallyOff
      ? "Off"
      : `${volumePct}%`;

  const triggerAriaLabel = globalMuted
    ? "Trilha musical: Música silenciada pelo Mestre. Abrir controles de música."
    : locallyOff
      ? "Trilha musical desligada localmente. Abrir controles de música."
      : `Trilha musical em ${volumePct}%. Abrir controles de música.`;

  let statusText = "Silêncio fora de combate";
  if (globalMuted) {
    statusText = "Música silenciada pelo Mestre";
  } else if (localPrefs.muted) {
    statusText = "Música silenciada (só para você)";
  } else if (volumePct === 0) {
    statusText = "Volume em 0% (música desligada)";
  } else if (!desiredTrack) {
    statusText = sessionPreset === "silence" ? "Trilha da sessão em silêncio" : "Silêncio fora de combate";
  } else if (engineState.mediaPaused) {
    statusText = `Pausada durante vídeo/narração · ${desiredTrack.title}`;
  } else if (engineState.sessionPaused) {
    statusText = `Pausada com a sessão · ${desiredTrack.title}`;
  } else if (engineState.tabHidden) {
    statusText = `Pausada em segundo plano · ${desiredTrack.title}`;
  } else if (!engineState.unlocked || engineState.autoplayBlocked) {
    statusText = `Pronta (${desiredTrack.title}) · clique para ouvir`;
  } else if (engineState.loadingTrackId) {
    statusText = `Carregando trilha: ${desiredTrack.title}…`;
  } else if (engineState.playing) {
    statusText = `Tocando: ${desiredTrack.title}`;
  } else if (engineState.failures > 0) {
    statusText = "Trilha indisponível neste dispositivo · o jogo continua sem música";
  } else {
    statusText = `Trilha: ${desiredTrack.title}`;
  }

  return (
    <div className="relative shrink-0">
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? dialogId : undefined}
        aria-label={triggerAriaLabel}
        title={globalMuted ? "Música silenciada pelo Mestre" : "Controles da trilha musical"}
        onClick={() => {
          unlock();
          if (!open) updatePopoverPosition();
          setOpen((prev) => !prev);
        }}
        className={`${triggerBaseClass} ${triggerToneClass} inline-flex items-center gap-1 font-medium transition`}
      >
        <span aria-hidden="true">♪</span>
        <span className="hidden sm:inline">Música</span>
        <span className="tabular-nums opacity-90">{compactLabel}</span>
      </button>

      {open && (
        <div
          ref={popoverRef}
          id={dialogId}
          role="dialog"
          aria-label="Mixer de trilha musical"
          style={{ top: popoverStyle.top, right: popoverStyle.right, maxHeight: `calc(100dvh - ${popoverStyle.top + 8}px)` }}
          className="fixed z-[90] w-72 max-w-[calc(100vw-1rem)] space-y-3 overflow-y-auto rounded-xl border border-[#d4a054]/45 bg-[#18110d]/98 p-3.5 text-left text-xs text-[#f3e6d0] shadow-2xl backdrop-blur-md"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#f0c36a]">
                Trilha musical dinâmica
              </p>
              <p
                role="status"
                className="mt-0.5 text-[11px] leading-snug text-[#b9a48a]"
              >
                {statusText}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                buttonRef.current?.focus();
              }}
              aria-label="Fechar mixer de música"
              className="rounded px-1.5 py-0.5 text-xs text-[#b9a48a] hover:bg-[#2a1d14] hover:text-[#f3e6d0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054]"
            >
              ✕
            </button>
          </div>

          {globalMuted && (
            <div
              role="alert"
              className="rounded-lg border border-amber-500/50 bg-amber-950/60 px-2.5 py-2 text-[11px] font-medium text-amber-100"
            >
              Música silenciada pelo Mestre
            </div>
          )}

          {/* Controle pessoal (sempre local por usuário/dispositivo) */}
          <div className="space-y-2.5 rounded-lg border border-[#3a2a1c] bg-[#120d0a] p-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-[#e6d7be]">
                Seu áudio musical
              </span>
              <button
                type="button"
                aria-pressed={localPrefs.muted}
                onClick={() => {
                  unlock();
                  toggleLocalMuted();
                }}
                className={`rounded-md border px-2 py-1 text-[11px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054] ${
                  localPrefs.muted
                    ? "border-[#c45c26] bg-[#3a1f14] text-[#f9c7b0]"
                    : "border-[#3a2a1c] bg-[#1f1610] text-[#e6d7be] hover:border-[#d4a054]/60"
                }`}
              >
                {localPrefs.muted ? "Silenciada (você)" : "Silenciar p/ mim"}
              </button>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-[#b9a48a]">
                <label htmlFor={`${dialogId}-vol`}>Volume da música</label>
                <span className="font-semibold tabular-nums text-[#f3e6d0]">
                  {volumePct}%
                </span>
              </div>
              <input
                id={`${dialogId}-vol`}
                type="range"
                min={0}
                max={100}
                step={1}
                value={volumePct}
                aria-label="Volume da música"
                aria-valuetext={`${volumePct}%`}
                onChange={(event) => {
                  unlock();
                  const next = Number(event.target.value) / 100;
                  setLocalVolume(next);
                  if (next > 0 && localPrefs.muted) {
                    setLocalMuted(false);
                  }
                }}
                className="w-full accent-[#d4a054]"
              />
              <div className="flex items-center justify-between gap-1 pt-0.5 text-[10px]">
                <button
                  type="button"
                  onClick={() => setLocalVolume(0)}
                  className="rounded border border-[#3a2a1c] px-1.5 py-0.5 text-[#b9a48a] hover:border-[#d4a054]/60 hover:text-[#f3e6d0]"
                >
                  0% (Desligado)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    unlock();
                    setLocalVolume(DEFAULT_MUSIC_VOLUME);
                    setLocalMuted(false);
                  }}
                  className="rounded border border-[#3a2a1c] px-1.5 py-0.5 text-[#b9a48a] hover:border-[#d4a054]/60 hover:text-[#f3e6d0]"
                >
                  Padrão 12%
                </button>
              </div>
            </div>

            <p className="text-[10px] leading-snug text-[#8f7b65]">
              Independente de dados, FX, ambiência e narração.
            </p>
          </div>

          {/* Controle global da sessão — exclusivo para Mestre autorizado */}
          {canControlSessionMute && onToggleGlobalMute && (
            <div className="space-y-2 rounded-lg border border-[#d4a054]/35 bg-[#1e150f] p-2.5">
              <p className="text-[11px] font-semibold text-[#f0c36a]">
                Controle do Mestre (sessão atual)
              </p>
              <button
                type="button"
                disabled={sessionBusy}
                aria-pressed={globalMuted}
                onClick={() => {
                  unlock();
                  void onToggleGlobalMute(!globalMuted);
                }}
                className={`w-full rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d4a054] disabled:opacity-50 ${
                  globalMuted
                    ? "border-amber-400/70 bg-amber-800/70 text-amber-50 hover:bg-amber-700/80"
                    : "border-[#d4a054]/50 bg-[#2a1d14] text-[#f3e6d0] hover:border-[#d4a054]"
                }`}
              >
                {globalMuted
                  ? "Reativar música da sessão"
                  : "Silenciar música para todos"}
              </button>
              <p className="text-[10px] leading-snug text-[#b9a48a]">
                Prevalece sobre o volume dos jogadores. Reativar mantém o mudo
                pessoal de quem silenciou localmente.
              </p>

              {onChangeSessionPreset && (
                <div className="space-y-1 pt-1">
                  <label
                    htmlFor={`${dialogId}-preset`}
                    className="block text-[10px] font-medium text-[#d4a054]"
                  >
                    Trilha da sessão (combate)
                  </label>
                  <select
                    id={`${dialogId}-preset`}
                    disabled={sessionBusy}
                    value={sessionPreset}
                    onChange={(event) => {
                      void onChangeSessionPreset(
                        event.target.value as MusicSessionPresetId,
                      );
                    }}
                    className="w-full rounded-md border border-[#3a2a1c] bg-[#120d0a] px-2 py-1 text-[11px] text-[#f3e6d0] focus:border-[#d4a054] focus:outline-none disabled:opacity-50"
                  >
                    {MUSIC_SESSION_PRESET_IDS.map((id) => (
                      <option key={id} value={id}>
                        {MUSIC_PRESET_LABELS[id]}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}

          <p className="text-[10px] text-[#786552]">
            Composição instrumental original de demonstração (CC0 / DVinte).
          </p>
        </div>
      )}
    </div>
  );
}
