"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { MusicMixerControl } from "@/components/audio/MusicMixerControl";
import { DiceCustomizerButton } from "@/components/dice/DiceCustomizerContext";

export function GameShell({
  title,
  stage,
  round,
  muted,
  onMutedChange,
  onResetCamera,
  onOpenSheet,
  exitHref = "/lobby",
  exitLabel = "Sair",
  onExit,
  stageLabel,
  badge,
  children,
}: {
  title: string;
  stage: number;
  round: number;
  muted: boolean;
  onMutedChange: (muted: boolean) => void;
  onResetCamera?: () => void;
  onOpenSheet?: () => void;
  exitHref?: string;
  exitLabel?: string;
  onExit?: () => void;
  stageLabel?: string;
  badge?: string;
  children: ReactNode;
}) {
  const [fullscreen, setFullscreen] = useState(false);

  useEffect(() => {
    const onChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-[#0c0908] text-[#f3e6d0] phone:touch-manipulation phone:select-none phone:pl-[env(safe-area-inset-left)] phone:pr-[env(safe-area-inset-right)] phone:pt-[env(safe-area-inset-top)]">
      <header className="flex h-11 shrink-0 items-center justify-between gap-1 overflow-hidden border-b border-[#d4a054]/15 bg-[#1a120e]/90 px-2 text-sm sm:gap-3 sm:px-3">
        <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden sm:gap-3">
          {onExit ? (
            <button
              type="button"
              onClick={onExit}
              className="shrink-0 min-w-0 max-w-full rounded-full bg-[#3a2a1c] px-2.5 py-1 text-xs text-[#f3e6d0] sm:shrink-0 sm:px-3 phone:flex phone:h-9 phone:max-w-[70px] phone:items-center phone:px-2 phone:text-[11px]"
            >
              <span className="truncate">{exitLabel}</span>
            </button>
          ) : (
            <Link
              href={exitHref}
              className="shrink-0 min-w-0 max-w-full rounded-full bg-[#3a2a1c] px-2.5 py-1 text-xs text-[#f3e6d0] sm:shrink-0 sm:px-3 phone:flex phone:h-9 phone:max-w-[70px] phone:items-center phone:px-2 phone:text-[11px]"
            >
              <span className="truncate">{exitLabel}</span>
            </Link>
          )}
          <p title={title} className="min-w-0 flex-1 truncate text-[#d4a054] phone:text-[11px]">{title}</p>
          {badge && (
            <span className="hidden shrink-0 rounded-full border border-[#d4a054]/30 bg-[#2a1d15] px-2.5 py-0.5 text-[11px] text-[#d4a054] md:inline-block">
              {badge}
            </span>
          )}
        </div>
        <p className="hidden shrink-0 text-xs text-[#b9a48a] sm:block">
          {stageLabel ?? `Etapa ${stage}`} · Rodada {round}
        </p>
        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          {onOpenSheet && (
            <button
              type="button"
              className="rounded-full bg-[#3a2a1c] px-3 py-1 text-xs phone:hidden"
              onClick={onOpenSheet}
            >
              Ficha
            </button>
          )}
          {onResetCamera && (
            <button
              type="button"
              className="shrink-0 rounded-full bg-[#3a2a1c] px-2.5 py-1 text-xs sm:px-3 phone:h-9 phone:px-2 phone:text-[11px]"
              onClick={onResetCamera}
            >
              Centralizar
            </button>
          )}
          <DiceCustomizerButton compact label="Dados" />
          <MusicMixerControl variant="shell" />
          <button
            type="button"
            className="shrink-0 rounded-full bg-[#3a2a1c] px-2.5 py-1 text-xs sm:px-3 phone:h-9 phone:px-2 phone:text-[11px]"
            onClick={() => onMutedChange(!muted)}
          >
            {muted ? "Som off" : "Som on"}
          </button>
          <button
            type="button"
            className="rounded-full bg-[#3a2a1c] px-3 py-1 text-xs phone:hidden"
            onClick={() => {
              if (document.fullscreenElement) void document.exitFullscreen();
              else void document.documentElement.requestFullscreen().catch(() => {});
            }}
          >
            {fullscreen ? "Janela" : "Tela cheia"}
          </button>
        </div>
      </header>
      <div className="relative min-h-0 flex-1">{children}</div>
    </div>
  );
}
