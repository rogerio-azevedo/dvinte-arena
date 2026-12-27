"use client";

import { useMemo, useState } from "react";
import { ArenaClient } from "@/components/ArenaClient";
import type { DiceCustomization } from "@/lib/dice3d/styles";
import { CampaignVictoryNotice } from "@/components/campaign/CampaignEndOverlay";
import { CombatGrimoireNoticeBanner } from "@/components/campaign/CombatGrimoireNoticeBanner";
import { CampaignExploration } from "@/components/campaign/CampaignExploration";
import { CampaignWorldMap } from "@/components/campaign/CampaignWorldMap";
import { ChapterPathGraph } from "@/components/campaign/ChapterPathGraph";
import {
  PartyResourcesPanel,
  type PartyCompanionReturnActions,
} from "@/components/campaign/PartyResourcesPanel";
import { PostCombatBar } from "@/components/campaign/PostCombatBar";
import {
  buildPostCombatLiveCue,
  buildPostCombatMarkers,
  getPostCombatSpec,
  hasPostCombatExplorationSpec,
  resolveCurrentEncounterId,
} from "@/lib/campaign/post-combat";
import {
  CH05_STRONGBOX_MIMIC_TITLE,
  getProjectedPostCombatSecondaryStatus,
} from "@/lib/campaign/post-combat-mimic";
import { isPlayerControlledStoryCombatant } from "@/lib/campaign/companions";
import { getDynamicCampEligibility } from "@/lib/campaign/dynamic-camp";
import { getCampaignStageMedia } from "@/lib/campaign/stage-media";
import { heroOwnedLightItems } from "@/lib/campaign/vision";
import { campaignBattlePreset } from "@/lib/minis/campaign-battle-presets";
import { currentActor } from "@/lib/rules/combat/engine";
import { isInitiativePending } from "@/lib/rules/interactive-rolls";
import { chebyshevSquares } from "@/lib/rules/grid";
import {
  CAMPAIGN_VALDORIA,
  FIRST_CHAPTER_ID,
  getCampaignChapter,
  getNextChapter,
  canAccessChapter,
} from "@/lib/campaign/valdoria";
import type { TableState, Play } from "./shared";
import s from "./coop.module.css";

type Props = {
  state: TableState;
  admin: boolean;
  play: Play;
  busy: boolean;
  onlineUserIds?: readonly string[];
  onRefresh?: () => void | Promise<void>;
};

export function buildCoopCompanionReturnActions(
  state: TableState,
  play: Play,
  onlineUserIds?: readonly string[],
): PartyCompanionReturnActions {
  const onlineOtherUserIds = (onlineUserIds ?? []).filter((uid) => uid !== state.you);
  return {
    currentUserId: state.you,
    onlineOtherUserIds,
    onValidateLegacyDeath: (payload) => {
      if (!payload.explicitUserConfirmed) return;
      void play({
        type: "companion-return-validate-legacy",
        companionId: payload.companionId,
        deathAtElapsedSeconds: payload.deathAtElapsedSeconds,
        deathCause: payload.deathCause,
        bodyState: payload.bodyState,
        explicitUserConfirmed: true,
        ...(payload.notePt ? { notePt: payload.notePt } : {}),
      });
    },
    onCastClericResurrection: (payload) =>
      void play({
        type: "companion-return-cleric-resurrect",
        companionId: payload.companionId,
        casterHeroId: payload.casterHeroId,
        spellId: payload.spellId,
        ...(payload.selectedSource ? { selectedSource: payload.selectedSource } : {}),
      }),
    onGrantCoopConsent: (companionId, spellId) =>
      void play({
        type: "companion-return-coop-consent",
        companionId,
        spellId,
      }),
    onMarkCoopClockReady: (companionId, actionKind) =>
      void play({
        type: "companion-return-coop-ready",
        companionId,
        actionKind,
      }),
    onExecuteTempleService: (payload) =>
      void play({
        type: "companion-return-temple-service",
        companionId: payload.companionId,
        serviceKind: payload.serviceKind,
        paymentMode: payload.paymentMode,
      }),
    onBuySanctuaryDiamond: (payload) =>
      void play({
        type: "companion-return-buy-diamond",
        buyerHeroId: payload.buyerHeroId,
        diamondItemId: payload.diamondItemId,
        quantity: payload.quantity,
      }),
    onExecuteDruidRitual: (payload) => {
      if (!payload.confirmedSeparateNewAnimal) return;
      void play({
        type: "companion-return-druid-ritual",
        companionId: payload.companionId,
        ownerHeroId: payload.ownerHeroId,
        newSpeciesId: payload.newSpeciesId,
        newName: payload.newName,
        knownTricks: payload.knownTricks,
        bonusTricks: payload.bonusTricks,
        confirmedSeparateNewAnimal: true,
        ...(payload.confirmedDuplicateNameIsNewAnimal
          ? { confirmedDuplicateNameIsNewAnimal: true }
          : {}),
      });
    },
  };
}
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
      ...getCampaignStageMedia(stage, progress.journeys?.[chapter.id]?.events),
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

export function Journey({ state, admin, play, busy, onlineUserIds, onRefresh }: Props) {
  const { chapter, stage, progress } = scene(state);
  const [showMap, setShowMap] = useState(false);
  const next = getNextChapter(chapter.id);
  const complete = progress.phase === "chapter_complete";
  const story = describeStory(state);
  const mediaKey = `${story.videoUrl ?? ""}|${story.posterUrl ?? ""}`;
  const ready = state.party.every((h) =>
    state.session?.participants.includes(h.ownerId!),
  );
  const chapterProgress = progress.journeys?.[chapter.id] ?? null;
  const fullSaveForMap = {
    ...progress,
    mode: "local-pilot" as const,
    revision: state.revision,
    party: state.party,
  };
  const companionReturnActions = useMemo(
    () => buildCoopCompanionReturnActions(state, play, onlineUserIds),
    [state, play, onlineUserIds],
  );
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <small>{story.eyebrow}</small>
        <button
          type="button"
          className={s.muted}
          onClick={() => setShowMap((current) => !current)}
        >
          {showMap ? "Ocultar mapa e progresso" : "Mapa geral e caminhos"}
        </button>
      </div>
      {showMap && (
        <div className="my-2 space-y-3">
          <CampaignWorldMap save={fullSaveForMap} compact />
          <ChapterPathGraph chapter={chapter} progress={chapterProgress} />
        </div>
      )}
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
      <CampaignExploration
        save={fullSaveForMap}
        onApplyOutcome={(targetId) =>
          void play({ type: "explore-apply-outcome", targetId })
        }
        coop={{
          viewerUserId: state.you,
          canApplyOutcome: admin,
          serverNowMs: state.serverNowMs ?? null,
          busy,
          onRequestCheck: (targetId, actionId) =>
            play({ type: "explore-check", targetId, actionId }),
          onResolveRoll: (rollRequestId, expectedRollVersion) =>
            play({
              type: "explore-resolve-roll",
              rollRequestId,
              ...(expectedRollVersion !== undefined ? { expectedRollVersion } : {}),
            }),
          onUtilityCommand: (command) => play(command),
          onTimeoutCheck: onRefresh,
        }}
      />
      {progress.phase !== "overview" && progress.phase !== "prologue" && (
        <div className="my-3">
          <PartyResourcesPanel
            save={fullSaveForMap}
            controlledHeroId={state.party.find((h) => h.ownerId === state.you)?.id ?? null}
            busy={busy}
            onPrepareAction={(action) => void play({ type: "prepare-action", action })}
            companionReturnActions={companionReturnActions}
            grimoireSyncPreviews={
              state.grimoireSyncPreview
                ? { [state.grimoireSyncPreview.heroId]: state.grimoireSyncPreview }
                : undefined
            }
            onSyncGrimoire={(_heroId, expectedSourceRevision) =>
              void play({ type: "sync-grimoire", expectedSourceRevision })
            }
            onOpenCamp={
              admin && getDynamicCampEligibility(fullSaveForMap).allowed
                ? () => void play({ type: "dcamp-open" })
                : undefined
            }
          />
        </div>
      )}
      {stage?.id === "bridge-gallery" &&
        chapterProgress?.events.includes("bridge-brena-torch-lent") && (
          <p className="rounded-xl border border-[#d4a054]/45 bg-[#2a1d14] px-3.5 py-2.5 text-sm text-[#f0c36a]">
            🔥 <strong>Tocha de Brena recebida:</strong> está na mochila de{" "}
            <strong>{state.party[0]?.name ?? "líder do grupo"}</strong>. No combate,
            use <strong>Acender Tocha</strong> no topo do tabuleiro para iluminar o
            breu da galeria.
          </p>
        )}
      {stage?.kind === "choice" && (
        <div className="grid gap-3 sm:grid-cols-2">
          {stage.options.map((option) => (
            <button
              key={option.id}
              type="button"
              disabled={busy || !admin}
              onClick={() => admin && play({ type: "choice", optionId: option.id })}
              className="!flex !flex-col !items-stretch !overflow-hidden !rounded-xl !border !border-[#d4a054]/40 !bg-[#1a120e] !p-0 !text-left !text-[#f3e6d0] hover:!border-[#c45c26] disabled:!opacity-80"
            >
              {option.imageUrl && (
                <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#120d0a]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={option.imageUrl}
                    alt={option.label}
                    className="h-full w-full object-cover"
                  />
                  {option.routeBadge && (
                    <span className="absolute left-2 top-2 rounded-full bg-[#140f0c]/85 px-2.5 py-0.5 text-[10px] font-semibold text-[#f0c36a]">
                      {option.routeBadge}
                    </span>
                  )}
                </div>
              )}
              <div className="space-y-1 p-3.5">
                {!option.imageUrl && option.routeBadge && (
                  <span className="inline-block rounded-full bg-[#2a1d14] px-2 py-0.5 text-[10px] font-semibold text-[#f0c36a]">
                    {option.routeBadge}
                  </span>
                )}
                <span className="block text-sm font-semibold text-[#ffebcb]">
                  {option.label}
                </span>
                {option.description && (
                  <span className="block text-xs font-normal text-[#c9b79f]">
                    {option.description}
                  </span>
                )}
              </div>
            </button>
          ))}
        </div>
      )}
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
      ) : stage?.kind === "choice" ? null : stage?.kind === "encounter" ||
        progress.phase === "chapter_intro" ? (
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
  onlineUserIds,
  presentationEpoch = 0,
  onRefresh,
  exit,
}: Props & { presentationEpoch?: number; onRefresh?: () => void | Promise<void>; exit: () => void }) {
  const { chapter, stage, progress } = scene(state);
  const [presenting, setPresenting] = useState(false);
  const companionReturnActions = useMemo(
    () => buildCoopCompanionReturnActions(state, play, onlineUserIds),
    [state, play, onlineUserIds],
  );
  const combat = progress.activeCombat!;
  const initiativePending = isInitiativePending(combat);
  const encounter =
    stage?.kind === "encounter" || stage?.kind === "camp"
      ? stage.encounter
      : chapter.encounter;
  const isHiddenTurn = Boolean(
    state.currentActorHidden ||
      (combat.status === "active" &&
        (combat.turnIndex < 0 || combat.turnIndex >= combat.initiative.length)),
  );
  const unit = combat.pendingAoo
    ? combat.combatants.find((c) => c.id === combat.pendingAoo!.reactorId)
    : combat.status === "active" && combat.initiative.length > 0 && !initiativePending && !isHiddenTurn
      ? currentActor(combat)
      : undefined;
  const won = combat.status === "party_won";
  const canRetry = state.party.every((h) =>
    state.session?.participants.includes(h.ownerId!),
  );
  const myHero = state.party.find((h) => h.ownerId === state.you) ?? null;
  const activeLightSet = new Set(state.activeLightIds ?? []);
  const brenaLentTorch = Boolean(
    progress.journeys?.[chapter.id]?.events.includes("bridge-brena-torch-lent"),
  );
  const lightItems =
    state.combatVision?.enabled && myHero
      ? heroOwnedLightItems(myHero).map((item) => ({
          ...item,
          active: activeLightSet.has(item.id),
          title:
            item.id === "torch" && brenaLentTorch
              ? "Tocha emprestada por Brena na entrada da galeria (na sua mochila)"
              : `${item.label} na mochila de ${myHero.name}`,
        }))
      : [];
  const allyTorchHolder =
    state.combatVision?.enabled && lightItems.length === 0
      ? state.party.find(
          (hero) =>
            hero.ownerId !== state.you && heroOwnedLightItems(hero).length > 0,
        )
      : null;
  const allyLightLit = Boolean(
    allyTorchHolder &&
      state.combatVision?.visibleLightSources.some(
        (src) => src.id.startsWith(`hero-light:${allyTorchHolder.id}:`),
      ),
  );
  const activeOwnLights = lightItems.filter((item) => item.active);
  const lightStatusText =
    activeOwnLights.length > 0 && myHero
      ? `🔥 ${activeOwnLights.map((item) => item.label).join(", ")} ativa com ${myHero.name}${brenaLentTorch && activeOwnLights.some((i) => i.id === "torch") ? " (tocha de Brena)" : ""}`
      : allyTorchHolder
        ? allyLightLit
          ? `🔥 Luz ativa com ${allyTorchHolder.name}${brenaLentTorch ? " (tocha de Brena)" : ""}`
          : `Tocha na mochila de ${allyTorchHolder.name}${brenaLentTorch ? " (emprestada por Brena)" : ""}`
        : null;
  const fullSaveForExplore = {
    ...progress,
    mode: "local-pilot" as const,
    revision: state.revision,
    party: state.party,
  };
  const secondaryStatus = getProjectedPostCombatSecondaryStatus(fullSaveForExplore);
  const isMimicActive = secondaryStatus === "active";
  const isMimicDefeated = secondaryStatus === "defeated";
  const isMimicEncounter = isMimicActive || isMimicDefeated;
  const currentEncounterId = resolveCurrentEncounterId(fullSaveForExplore);
  const canExploreEncounter = hasPostCombatExplorationSpec(currentEncounterId);
  const isExploringPostCombat = Boolean(
    !isMimicEncounter && won && progress.postCombat?.active && canExploreEncounter,
  );
  const activeEncounterStage =
    stage?.kind === "encounter" || stage?.kind === "camp" ? stage : undefined;
  const postCombatMarkers = isExploringPostCombat
    ? buildPostCombatMarkers(fullSaveForExplore)
    : [];
  const postCombatLiveCue = isExploringPostCombat
    ? buildPostCombatLiveCue(progress.postCombat?.activeCue)
    : null;
  const handleCoopMarkerClick = (markerId: string) => {
    if (!myHero || !progress.postCombat?.active) return;
    const spec = getPostCombatSpec(progress.postCombat.encounterId, combat.map);
    const item = spec.interactables.find((i) => i.id === markerId);
    const myUnit = combat.combatants.find((c) => c.id === myHero.id);
    if (!item || !myUnit) return;
    if (chebyshevSquares(myUnit.position, item.position) <= 2) {
      void play({ type: "explore-interact", targetId: markerId });
    } else {
      void play({ type: "explore-move", destination: item.position });
    }
  };
  const diceStylesByUserId = useMemo(() => {
    const map: Record<string, DiceCustomization | null | undefined> = {};
    for (const member of state.members) {
      map[member.userId] = member.diceStyle ?? null;
    }
    return map;
  }, [state.members]);
  return (
    <ArenaClient
      sheetContext="arena-coop"
      skipInitialPlayback
      presentationEpoch={presentationEpoch}
      you={state.you}
      diceStylesByUserId={diceStylesByUserId}
      title={isMimicEncounter ? CH05_STRONGBOX_MIMIC_TITLE : encounter?.title ?? chapter.title}
      combat={combat}
      currentActorHidden={Boolean(state.currentActorHidden)}
      turnBannerOverride={won || (isMimicActive && initiativePending) ? null : undefined}
      vision={state.combatVision ?? null}
      lightItems={lightItems}
      lightStatusText={lightStatusText}
      onToggleLight={
        myHero
          ? (itemId, active) => play({ type: "light", itemId, active })
          : undefined
      }
      postCombatMode={
        isExploringPostCombat && !presenting && progress.postCombat && myHero
          ? {
              activeHeroId: myHero.id,
              markers: postCombatMarkers,
              liveCue: postCombatLiveCue,
              onMoveHero: (_heroId, destination) =>
                play({ type: "explore-move", destination }),
              onClickMarker: handleCoopMarkerClick,
              bar: (
                <PostCombatBar
                  save={fullSaveForExplore}
                  combat={combat}
                  postCombat={progress.postCombat}
                  builds={state.party}
                  activeHeroId={myHero.id}
                  busy={busy}
                  onSense={(_heroId, sense, choiceId) =>
                    void play({
                      type: "explore-sense",
                      sense,
                      ...(choiceId ? { choiceId } : {}),
                    })
                  }
                  onSearch={() => void play({ type: "explore-search" })}
                  onInteract={(_heroId, targetId) =>
                    void play({ type: "explore-interact", targetId })
                  }
                  controlledHeroId={myHero.id}
                  onPrepareAction={(action) => void play({ type: "prepare-action", action })}
                  companionReturnActions={companionReturnActions}
                  onOpenCamp={
                    admin && getDynamicCampEligibility(fullSaveForExplore).allowed
                      ? () => void play({ type: "dcamp-open" })
                      : undefined
                  }
                />
              ),
            }
          : null
      }
      builds={state.party}
      scenePreset={
        chapter.id === FIRST_CHAPTER_ID
          ? "valdoria-caravan"
          : stage?.kind === "camp"
            ? "camp-night"
            : campaignBattlePreset(
                stage?.kind === "encounter" ? stage.encounter.id : undefined,
              )
      }
      stage={chapter.number}
      canControl={(id) =>
        isPlayerControlledStoryCombatant(combat, state.party, id, state.you)
      }
      busy={busy}
      onAction={(action) => play({ type: "act", action })}
      onPresentingChange={setPresenting}
      serverNowMs={state.serverNowMs ?? null}
      onExpirePendingRolls={onRefresh}
      canEditBuild={() => false}
      accessibleTargets
      shell={{
        exitLabel: "Grupo",
        onExit: exit,
        stageLabel: "Cap. " + chapter.number + " · " + chapter.title,
        badge: isMimicEncounter
          ? "Emboscada do Cofre · rev. " + state.revision
          : isExploringPostCombat
            ? "Exploração Livre · rev. " + state.revision
            : "Cooperativo · rev. " + state.revision,
      }}
      topBanner={
        won ? (
          <CampaignVictoryNotice
            chapter={chapter}
            save={fullSaveForExplore}
            combat={combat}
            builds={state.party}
            presenting={presenting}
            encounterStage={activeEncounterStage}
            exploring={isExploringPostCombat}
            coopReward={state.reward}
            isCoop
            revision={state.revision}
            canAdvance={admin}
            busy={busy}
            onExploreDungeon={
              admin && !isExploringPostCombat && canExploreEncounter
                ? () => void play({ type: "explore-start" })
                : undefined
            }
            onCompleteChapter={admin ? () => void play({ type: "advance" }) : undefined}
            onReturnOverview={exit}
            returnLabel="Grupo"
            onPrepareAction={
              !isExploringPostCombat
                ? (action) => void play({ type: "prepare-action", action })
                : undefined
            }
            companionReturnActions={!isExploringPostCombat ? companionReturnActions : undefined}
            controlledHeroId={myHero?.id ?? null}
            onOpenCamp={
              !isExploringPostCombat &&
              admin &&
              getDynamicCampEligibility(fullSaveForExplore).allowed
                ? () => void play({ type: "dcamp-open" })
                : undefined
            }
          />
        ) : (
          <div
            data-testid="turn"
            role={isMimicActive ? "status" : undefined}
            aria-live={isMimicActive ? "polite" : undefined}
            className={
              isMimicActive
                ? "max-w-full break-words rounded-xl border border-[#e08a7a]/60 bg-[#26120e]/92 px-4 py-1 text-center text-sm text-[#ffe8df] sm:max-w-[min(100%,36rem)]"
                : "max-w-full break-words rounded-xl bg-black/80 px-4 py-1 text-center text-sm text-amber-100 sm:max-w-[min(100%,36rem)]"
            }
          >
            {isMimicActive ? "Emboscada · Mímico do Cofre · " : ""}
            {initiativePending
              ? "Rolagem de iniciativa"
              : unit?.ownerId === state.you
                ? unit.companionMeta
                  ? "Sua vez · " + unit.name
                  : "Sua vez"
                : unit
                  ? "Vez de " + unit.name
                  : "Fim do encontro"}{" "}
            · rev. {state.revision}
          </div>
        )
      }
      topNotice={
        combat.status === "active" && state.grimoireSyncPreview?.combatNoticePt ? (
          <CombatGrimoireNoticeBanner
            notices={[state.grimoireSyncPreview.combatNoticePt]}
            scopeKey={`${state.session?.id ?? "coop"}:${state.progress.checkpoint?.encounterId ?? "ch1"}:${state.progress.checkpoint?.attempt ?? 1}:${combat.seed}`}
          />
        ) : undefined
      }
      renderEndOverlay={({ presenting: overlayPresenting }) =>
        overlayPresenting || combat.status === "active" || won ? null : (
          <div className={s.overlay}>
            <section className={s.end}>
              <h2>{isMimicDefeated ? "Derrota diante do Mímico" : "Derrota"}</h2>
              <p>
                {isMimicDefeated
                  ? "O Mímico do Cofre do Pedágio derrubou o grupo. O Capitão Orc continua derrotado; recomece a partir do momento anterior à abertura do cofre."
                  : stage?.kind === "encounter" || stage?.kind === "camp"
                    ? stage.defeatText
                    : chapter.defeatResolution?.headline}
              </p>
              {admin ? (
                <>
                  {!canRetry && (
                    <p>Aguarde todos os heróis voltarem à sessão.</p>
                  )}
                  <button
                    disabled={busy || !canRetry}
                    onClick={() => play({ type: "retry" })}
                  >
                    {isMimicDefeated ? "Tentar novamente (Mímico)" : "Tentar novamente"}
                  </button>
                  {!isMimicDefeated && stage?.kind === "encounter" && stage.optional && (
                    <button
                      disabled={busy}
                      onClick={() => play({ type: "skip" })}
                    >
                      Pular encontro opcional
                    </button>
                  )}
                </>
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
