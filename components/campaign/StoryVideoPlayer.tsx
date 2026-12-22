"use client";

import { useState, type ReactNode } from "react";
import type { CampaignSceneMedia } from "@/lib/campaign/types";

export function StoryVideoPlayer({
  media,
  primaryActionLabel,
  skipLabel,
  backLabel = "Voltar à campanha",
  onPrimaryAction,
  onSkip,
  onBack,
  metaSlot,
}: {
  media: CampaignSceneMedia;
  primaryActionLabel: string;
  skipLabel: string;
  backLabel?: string;
  onPrimaryAction: () => void;
  onSkip: () => void;
  onBack?: () => void;
  metaSlot?: ReactNode;
}) {
  const [videoFailed, setVideoFailed] = useState(false);
  const [posterFailed, setPosterFailed] = useState(false);
  const [videoEnded, setVideoEnded] = useState(false);
  const [readMode, setReadMode] = useState(false);
  const [retryKey, setRetryKey] = useState(0);

  const showFallbackProseStage = videoFailed || readMode;

  function handleRetryVideo() {
    setVideoFailed(false);
    setVideoEnded(false);
    setReadMode(false);
    setRetryKey((current) => current + 1);
  }

  return (
    <section className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.25em] text-[#c45c26]">{media.subtitle}</p>
          <h1 className="mt-1 text-2xl font-semibold text-[#f3e6d0] sm:text-3xl">{media.title}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="rounded-full border border-[#3a2a1c] bg-[#221812] px-4 py-2 text-sm text-[#b9a48a] hover:border-[#d4a054]/50 hover:text-[#f3e6d0]"
            >
              {backLabel}
            </button>
          )}
          <button
            type="button"
            onClick={onSkip}
            className="rounded-full border border-[#d4a054]/40 bg-[#2a1d15] px-4 py-2 text-sm font-medium text-[#d4a054] hover:border-[#d4a054] hover:bg-[#3a2a1c]"
          >
            {skipLabel}
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-[#d4a054]/25 bg-[#120d0a] shadow-2xl">
        <div className="relative aspect-video w-full bg-[#0c0908]">
          {!showFallbackProseStage ? (
            <video
              key={`${media.videoUrl}:${retryKey}`}
              controls
              playsInline
              preload="metadata"
              poster={posterFailed ? undefined : media.posterUrl}
              aria-label={media.title}
              className="h-full w-full bg-black object-cover"
              onEnded={() => setVideoEnded(true)}
              onError={() => setVideoFailed(true)}
            >
              <source
                src={media.videoUrl}
                type="video/mp4"
                onError={() => setVideoFailed(true)}
              />
              Seu navegador não suporta reprodução de vídeo em HTML5. Leia a narração em prosa abaixo.
            </video>
          ) : (
            <div className="relative flex h-full w-full flex-col justify-end overflow-y-auto bg-gradient-to-b from-[#221812] via-[#17100c] to-[#0e0a08] p-5 sm:p-8">
              {!posterFailed && (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={media.posterUrl}
                  alt={media.title}
                  onError={() => setPosterFailed(true)}
                  className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-25"
                />
              )}
              <div className="relative z-10 max-w-3xl space-y-3 rounded-xl border border-[#d4a054]/25 bg-[#140f0c]/90 p-5 backdrop-blur-sm">
                <p
                  role="status"
                  className="text-xs font-medium uppercase tracking-[0.2em] text-[#d4a054]"
                >
                  {videoFailed
                    ? "Vídeo indisponível — exibindo a narração completa em prosa"
                    : "Modo leitura em prosa"}
                </p>
                {media.prose.map((paragraph, index) => (
                  <p key={index} className="text-sm leading-7 text-[#f3e6d0] sm:text-base">
                    {paragraph}
                  </p>
                ))}
                <div className="flex flex-wrap gap-2 pt-2">
                  <button
                    type="button"
                    onClick={handleRetryVideo}
                    className="rounded-full border border-[#d4a054]/40 bg-[#221812] px-4 py-1.5 text-xs text-[#d4a054] hover:border-[#d4a054]"
                  >
                    {videoFailed ? "Tentar vídeo novamente" : "Voltar ao player de vídeo"}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#3a2a1c] bg-[#1a120e] px-4 py-3 text-xs text-[#b9a48a]">
          <span>
            {videoFailed
              ? "Fallback em prosa ativo. Você pode continuar sem depender do vídeo."
              : videoEnded
                ? "Cena concluída. Prossiga quando estiver pronto."
                : "Use os controles do vídeo para assistir ou avance diretamente quando preferir."}
          </span>
          <button
            type="button"
            onClick={() => {
              if (videoFailed) handleRetryVideo();
              else setReadMode((current) => !current);
            }}
            className="rounded-full border border-[#3a2a1c] bg-[#221812] px-3 py-1 text-xs text-[#d4a054] hover:border-[#d4a054]/60"
          >
            {videoFailed
              ? "Tentar vídeo novamente"
              : readMode
                ? "Mostrar vídeo"
                : "Ler em prosa"}
          </button>
        </div>
      </div>

      {!showFallbackProseStage && (
        <article
          aria-label="Narração em prosa"
          className="space-y-3 rounded-2xl border border-[#3a2a1c] bg-[#221812]/90 p-5 sm:p-6"
        >
          <p className="text-xs uppercase tracking-[0.22em] text-[#d4a054]">Narração em prosa</p>
          {media.prose.map((paragraph, index) => (
            <p key={index} className="text-sm leading-7 text-[#e6d7be] sm:text-base">
              {paragraph}
            </p>
          ))}
        </article>
      )}

      {metaSlot}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#3a2a1c] pt-4">
        <p className="text-xs text-[#b9a48a]">
          Navegação liberada sem depender de reprodução automática.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onSkip}
            className="rounded-full border border-[#3a2a1c] bg-[#221812] px-5 py-2.5 text-sm text-[#e6d7be] hover:border-[#d4a054]/60"
          >
            {skipLabel}
          </button>
          <button
            type="button"
            onClick={onPrimaryAction}
            className={`rounded-full px-6 py-2.5 text-sm font-semibold text-white transition ${
              videoEnded
                ? "bg-[#d46b2c] ring-2 ring-[#d4a054]/60"
                : "bg-[#c45c26] hover:bg-[#d46b2c]"
            }`}
          >
            {primaryActionLabel}
          </button>
        </div>
      </div>
    </section>
  );
}
