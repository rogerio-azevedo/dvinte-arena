"use client";

import { useState } from "react";
import { ArenaClient } from "@/components/ArenaClient";
import { heroOwnedLightItems } from "@/lib/campaign/vision";
import { getCatalogItem } from "@/lib/data/srd";
import { campaignBattlePreset } from "@/lib/minis/campaign-battle-presets";
import { currentActor } from "@/lib/rules/combat/engine";
import {
  CAMPAIGN_VALDORIA,
  FIRST_CHAPTER_ID,
  getCampaignChapter,
  getNextChapter,
  canAccessChapter,
} from "@/lib/campaign/valdoria";
import type { TableState, Play } from "./shared";
import s from "./coop.module.css";

type Props = { state: TableState; admin: boolean; play: Play; busy: boolean };
type StoryView = {
  eyebrow: string;
  title: string;
  prose: string[];
  quote?: { speaker: string; text: string };
  videoUrl?: string;
  posterUrl?: string;
};

function scene(state: TableState) {
  const progress = state.progress;
  const chapter = getCampaignChapter(progress.activeChapterId)!;
  const stage = chapter.journey?.stages.find(
    (st) => st.id === progress.journeys?.[chapter.id]?.stageId,
  );
  return { chapter, stage, progress };
}

function describeStory(state: TableState): StoryView {
  const { chapter, stage, progress } = scene(state);
  const campaign = CAMPAIGN_VALDORIA;
  const chapterLabel = `Capítulo ${chapter.number} · ${chapter.title}`;

  if (progress.phase === "overview") {
    return {
      eyebrow: campaign.subtitle,
      title: campaign.title,
      prose: campaign.loreSummary,
      posterUrl: campaign.coverUrl,
    };
  }
  if (progress.phase === "prologue") {
    return {
      eyebrow: campaign.prologue.subtitle,
      title: campaign.prologue.title,
      prose: campaign.prologue.prose,
      videoUrl: campaign.prologue.videoUrl,
      posterUrl: campaign.prologue.posterUrl,
    };
  }
  if (progress.phase === "chapter_complete") {
    const resolution = chapter.victoryResolution;
    return {
      eyebrow: chapterLabel,
      title: resolution?.headline ?? stage?.title ?? "Capítulo concluído",
      prose: resolution?.prose ?? stage?.prose ?? [chapter.title],
      quote: resolution
        ? {
            speaker: `${resolution.survivorName} · ${resolution.survivorRole}`,
            text: resolution.survivorQuote,
          }
        : undefined,
      posterUrl: chapter.posterUrl ?? stage?.posterUrl,
    };
  }
  if (stage) {
    return {
      eyebrow: chapterLabel,
      title: stage.title,
      prose: stage.prose,
      videoUrl: stage.kind === "scene" ? stage.videoUrl : undefined,
      posterUrl: stage.posterUrl,
    };
  }
  return {
    eyebrow: chapterLabel,
    title: chapter.introScene?.title ?? chapter.title,
    prose: chapter.introScene?.prose ?? [],
    videoUrl: chapter.introScene?.videoUrl,
    posterUrl: chapter.introScene?.posterUrl ?? chapter.posterUrl,
  };
}

function StoryMedia({
  title,
  videoUrl,
  posterUrl,
}: {
  title: string;
  videoUrl?: string;
  posterUrl?: string;
}) {
  const [videoFailed, setVideoFailed] = useState(false);
  const [posterFailed, setPosterFailed] = useState(false);
  const [videoEnded, setVideoEnded] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [retryKey, setRetryKey] = useState(0);

  function retryVideo() {
    setVideoFailed(false);
    setVideoEnded(false);
    setHidden(false);
    setRetryKey((current) => current + 1);
  }

  if (videoUrl) {
    return (
      <div className={s.media}>
        {!videoFailed && !hidden ? (
          <div className={s.videoWrap}>
            <video
              key={`${videoUrl}:${retryKey}`}
              controls
              playsInline
              preload="metadata"
              poster={posterFailed ? undefined : posterUrl}
              aria-label={title}
              className={s.video}
              onEnded={() => setVideoEnded(true)}
              onError={() => setVideoFailed(true)}
            >
              <source
                src={videoUrl}
                type="video/mp4"
                onError={() => setVideoFailed(true)}
              />
              Seu navegador não suporta reprodução de vídeo em HTML5. Leia a
              narração abaixo.
            </video>
          </div>
        ) : videoFailed ? (
          <div className={s.videoFallback}>
            {posterUrl && !posterFailed && (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={posterUrl}
                alt={title}
                className={s.videoFallbackImg}
                onError={() => setPosterFailed(true)}
              />
            )}
            <div className={s.videoFallbackBody}>
              <small role="status">
                Vídeo indisponível — leia a narração abaixo
              </small>
              <button
                type="button"
                className={s.mediaBtn}
                onClick={retryVideo}
              >
                Tentar vídeo novamente
              </button>
            </div>
          </div>
        ) : null}
        <div className={s.mediaBar}>
          <span>
            {videoFailed
              ? "Fallback em prosa ativo. Vocês podem continuar sem depender do vídeo."
              : hidden
                ? "Vídeo oculto — exibindo apenas a narração em prosa."
                : videoEnded
                  ? "Cena concluída."
                  : "Use os controles do vídeo para assistir ou avance quando o grupo estiver pronto."}
          </span>
          <button
            type="button"
            className={s.mediaBtn}
            onClick={() => {
              if (videoFailed) retryVideo();
              else setHidden((current) => !current);
            }}
          >
            {videoFailed
              ? "Tentar vídeo novamente"
              : hidden
                ? "Mostrar vídeo"
                : "Ocultar vídeo"}
          </button>
        </div>
      </div>
    );
  }

  if (posterUrl && !posterFailed) {
    return (
      <div className={s.posterWrap}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={posterUrl}
          alt={title}
          className={s.poster}
          onError={() => setPosterFailed(true)}
        />
      </div>
    );
  }

  return null;
}

export function Journey({ state, admin, play, busy }: Props) {
  const { chapter, stage, progress } = scene(state);
  const next = getNextChapter(chapter.id);
  const complete = progress.phase === "chapter_complete";
  const story = describeStory(state);
  const mediaKey = `${story.videoUrl ?? ""}|${story.posterUrl ?? ""}`;
  const ready = state.party.every((h) =>
    state.session?.participants.includes(h.ownerId!),
  );
  return (
    <>
      <small>{story.eyebrow}</small>
      <h2>{story.title}</h2>
      {(story.videoUrl || story.posterUrl) && (
        <StoryMedia
          key={mediaKey}
          title={story.title}
          videoUrl={story.videoUrl}
          posterUrl={story.posterUrl}
        />
      )}
      {story.quote && (
        <blockquote className={s.quote}>
          <cite>{story.quote.speaker}</cite>
          {story.quote.text}
        </blockquote>
      )}
      {story.prose.map((p, i) => (
        <p key={i}>{p}</p>
      ))}
      {!admin ? (
        <p>Aguardando o anfitrião conduzir a história.</p>
      ) : complete ? (
        next && canAccessChapter(next, progress.completedChapterIds) ? (
          <button
            disabled={busy}
            onClick={() => play({ type: "chapter", chapterId: next.id })}
          >
            Continuar · {next.title}
          </button>
        ) : (
          <p>
            Você concluiu os capítulos disponíveis. O progresso permanece salvo.
          </p>
        )
      ) : stage?.kind === "choice" ? (
        stage.options.map((option) => (
          <button
            key={option.id}
            disabled={busy}
            onClick={() => play({ type: "choice", optionId: option.id })}
          >
            {option.label} {option.description}
          </button>
        ))
      ) : stage?.kind === "encounter" || progress.phase === "chapter_intro" ? (
        <>
          <p>
            {stage?.kind === "encounter"
              ? stage.encounter.objective
              : chapter.encounter?.objective}
          </p>
          {!ready && (
            <p>Aguarde os demais heróis ou confirme uma nova formação.</p>
          )}
          <button
            disabled={busy || !ready}
            onClick={() => play({ type: "start" })}
          >
            Iniciar combate
          </button>
          {stage?.kind === "encounter" && stage.optional && (
            <button
              className={s.muted}
              disabled={busy}
              onClick={() => play({ type: "skip" })}
            >
              Pular encontro opcional
            </button>
          )}
        </>
      ) : (
        <button disabled={busy} onClick={() => play({ type: "advance" })}>
          Avançar
        </button>
      )}
    </>
  );
}
export function Battle({
  state,
  admin,
  play,
  busy,
  exit,
}: Props & { exit: () => void }) {
  const { chapter, stage, progress } = scene(state);
  const combat = progress.activeCombat!;
  const encounter =
    stage?.kind === "encounter" ? stage.encounter : chapter.encounter;
  const unit = combat.pendingAoo
    ? combat.combatants.find((c) => c.id === combat.pendingAoo!.reactorId)
    : combat.status === "active"
      ? currentActor(combat)
      : undefined;
  const won = combat.status === "party_won";
  const canRetry = state.party.every((h) =>
    state.session?.participants.includes(h.ownerId!),
  );
  const myHero = state.party.find((h) => h.ownerId === state.you) ?? null;
  const activeLightSet = new Set(state.activeLightIds ?? []);
  const lightItems =
    state.combatVision?.enabled && myHero
      ? heroOwnedLightItems(myHero).map((item) => ({
          ...item,
          active: activeLightSet.has(item.id),
        }))
      : [];
  return (
    <ArenaClient
      skipInitialPlayback
      title={encounter?.title ?? chapter.title}
      combat={combat}
      vision={state.combatVision ?? null}
      lightItems={lightItems}
      onToggleLight={
        myHero
          ? (itemId, active) => play({ type: "light", itemId, active })
          : undefined
      }
      builds={state.party}
      scenePreset={
        chapter.id === FIRST_CHAPTER_ID
          ? "valdoria-caravan"
          : campaignBattlePreset(
              stage?.kind === "encounter" ? stage.encounter.id : undefined,
            )
      }
      stage={chapter.number}
      canControl={(id) =>
        state.party.some((h) => h.id === id && h.ownerId === state.you)
      }
      busy={busy}
      onAction={(action) => play({ type: "act", action })}
      canEditBuild={() => false}
      accessibleTargets
      shell={{
        exitLabel: "Grupo",
        onExit: exit,
        stageLabel: "Cap. " + chapter.number + " · " + chapter.title,
        badge: "Cooperativo · rev. " + state.revision,
      }}
      topBanner={
        <div
          data-testid="turn"
          className="rounded-xl bg-black/80 px-4 py-1 text-sm text-amber-100"
        >
          {unit?.ownerId === state.you
            ? "Sua vez"
            : unit
              ? "Vez de " + unit.name
              : "Fim do encontro"}{" "}
          · rev. {state.revision}
        </div>
      }
      renderEndOverlay={({ presenting }) =>
        presenting || combat.status === "active" ? null : (
          <div className={s.overlay}>
            <section className={s.end}>
              <h2>{won ? "Vitória" : "Derrota"}</h2>
              <p>
                {stage?.kind === "encounter"
                  ? won
                    ? stage.victoryText
                    : stage.defeatText
                  : won
                    ? chapter.victoryResolution?.headline
                    : chapter.defeatResolution?.headline}
              </p>
              {won && (
                <p>
                  {state.reward
                    ? "Seu herói recebeu " +
                      state.reward.xp +
                      " XP" +
                      state.reward.loot
                        .map((id) => " · " + (getCatalogItem(id)?.name ?? id))
                        .join("")
                    : "Você acompanhou este encontro como reserva."}
                </p>
              )}
              {admin ? (
                won ? (
                  <button
                    disabled={busy}
                    onClick={() => play({ type: "advance" })}
                  >
                    Continuar jornada
                  </button>
                ) : (
                  <>
                    {!canRetry && (
                      <p>Aguarde todos os heróis voltarem à sessão.</p>
                    )}
                    <button
                      disabled={busy || !canRetry}
                      onClick={() => play({ type: "retry" })}
                    >
                      Tentar novamente
                    </button>
                    {stage?.kind === "encounter" && stage.optional && (
                      <button
                        disabled={busy}
                        onClick={() => play({ type: "skip" })}
                      >
                        Pular encontro opcional
                      </button>
                    )}
                  </>
                )
              ) : (
                <p>Aguardando o anfitrião.</p>
              )}
              <button className={s.muted} onClick={exit}>
                Grupo
              </button>
            </section>
          </div>
        )
      }
    />
  );
}
