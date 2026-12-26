"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArenaBoard3D, type ArenaBoardHandle } from "@/components/ArenaBoard3D";
import { useMyDiceStyle } from "@/lib/client/dice-style";
import type { BoardDiceState } from "@/lib/dice3d/board-dice";
import type { DiceCustomization } from "@/lib/dice3d/styles";
import {
  disposeSceneAudio,
  panForBoardOrigin,
  playSceneCueSound,
  setSceneMuted,
  startAmbientLoop,
  stopAllAmbientLoops,
  unlockSceneAudio,
} from "@/lib/audio/scene-cues";
import {
  buildCampPreviewCombat,
  projectCampCueForViewer,
  projectCampVisionForViewer,
  type CampaignCampState,
} from "@/lib/campaign/camp";
import type { CampaignCampStage, CampaignChapter } from "@/lib/campaign/types";
import { getHeroActiveLightIds, heroOwnedLightItems, type HeroLightItemId } from "@/lib/campaign/vision";
import { getRace } from "@/lib/data/srd/races";
import { summarizeBuild } from "@/lib/game/build-character";
import { formatSigned } from "@/lib/game/labels";
import type { AnimalCompanionRecord } from "@/lib/rules/companions";
import type { CharacterBuild, HighlightSquare, Position } from "@/lib/rules/types";
import type { ViewerVisionProjection } from "@/lib/rules/vision";
import type { EphemeralCueBroadcast, HeroSceneStance } from "@/lib/tabletop/scene";

const STANCE_LABEL: Record<HeroSceneStance, string> = {
  watch: "De guarda",
  awake: "De pé",
  seated: "Sentado",
  sleeping: "Dormindo",
};

const STANCE_BUTTONS: ReadonlyArray<{
  stance: HeroSceneStance;
  label: string;
  hint: string;
}> = [
  {
    stance: "seated",
    label: "Sentar",
    hint: "Postura visual acordada junto à fogueira (não impõe condição em combate)",
  },
  {
    stance: "sleeping",
    label: "Deitar / Dormir",
    hint: "Limita a visão pelo sono; se pego dormindo na emboscada, começa Caído",
  },
  {
    stance: "awake",
    label: "Levantar",
    hint: "Ficar de pé e pronto para se mover pela clareira",
  },
  {
    stance: "watch",
    label: "Fazer guarda",
    hint: "Assume a vigília voltado à mata escura e recebe sinais audíveis",
  },
];

const STANCE_BADGE: Record<HeroSceneStance, string> = {
  watch: "border-[#d4a054]/75 bg-[#2e2012] text-[#f0c36a]",
  awake: "border-[#4b8a5b]/65 bg-[#172b1e] text-[#9de6b1]",
  seated: "border-[#c45c26]/70 bg-[#2a1911] text-[#f4b183]",
  sleeping: "border-[#4a5568]/70 bg-[#181d26] text-[#a3b8d9]",
};

function shortRaceVisionTag(raceId: string): string {
  try {
    const race = getRace(raceId);
    if (race.vision.darkvisionFeet > 0) return `${race.name} · Escuro 18 m`;
    if (race.vision.lowLightMultiplier >= 2) return `${race.name} · Penumbra ×2`;
    return race.name;
  } catch {
    return raceId;
  }
}

export interface CampaignCampSceneProps {
  mode: "solo" | "coop";
  chapter: CampaignChapter;
  stage: CampaignCampStage;
  camp: CampaignCampState;
  party: CharacterBuild[];
  companions?: AnimalCompanionRecord[];
  you?: string | null;
  diceStylesByUserId?: Record<string, DiceCustomization | null | undefined>;
  /** In Co-op, restricts movement/stance controls to the local player's hero. */
  controlledHeroId?: string | null;
  /** In Co-op, only host/cohost starts night watch, combat, or withdrawal. */
  canLead?: boolean;
  /** Server-projected individual vision in Co-op; computed locally in Solo. */
  externalVision?: ViewerVisionProjection | null;
  /** Server-projected ephemeral cue in Co-op (null for non-watch/sleeping players). */
  externalCue?: EphemeralCueBroadcast | null;
  /** Active light IDs for the controlled hero in Co-op. */
  externalLightIds?: HeroLightItemId[];
  /** Sync epoch for Co-op reconnects (prevents animation replay). */
  presentationEpoch?: number;
  busy?: boolean;
  error?: string | null;
  exitLabel: string;
  onExit: () => void;
  onMoveHero: (heroId: string, destination: Position) => void;
  onSetStance: (heroId: string, stance: HeroSceneStance) => void;
  onToggleLight: (heroId: string, itemId: HeroLightItemId, active: boolean) => void;
  onStartNightWatch: () => void;
  onPerceive: (input: {
    heroId: string;
    skillId: "listen" | "spot";
    stimulusChoiceId?: string;
    accessibleBypass?: boolean;
  }) => void;
  onIgnoreCue: () => void;
  onStartCombat: () => void;
  onEvade: () => void;
}

export function CampaignCampScene({
  mode,
  chapter,
  stage,
  camp,
  party,
  companions,
  you = null,
  diceStylesByUserId,
  controlledHeroId = null,
  canLead = true,
  externalVision = null,
  externalCue = null,
  externalLightIds,
  presentationEpoch = 0,
  busy = false,
  error = null,
  exitLabel,
  onExit,
  onMoveHero,
  onSetStance,
  onToggleLight,
  onStartNightWatch,
  onPerceive,
  onIgnoreCue,
  onStartCombat,
  onEvade,
}: CampaignCampSceneProps) {
  const { style: myDiceStyle } = useMyDiceStyle();
  const [soloSelectedHeroId, setSoloSelectedHeroId] = useState<string | null>(
    () => party[0]?.id ?? null,
  );
  const [soloVisionMode, setSoloVisionMode] = useState<"individual" | "party">("individual");
  const [ambientCaptions, setAmbientCaptions] = useState(false);
  const [muted, setMuted] = useState(false);
  const [ambienceOn, setAmbienceOn] = useState(false);
  const [storyOpen, setStoryOpen] = useState(false);
  const [replayNonce, setReplayNonce] = useState(0);
  const [perceiveModal, setPerceiveModal] = useState<{
    heroId: string;
    step: "quiz" | "roll";
    stimulusChoiceId?: string;
    accessibleBypass?: boolean;
    skillId: "listen" | "spot";
  } | null>(null);
  const [tableDice, setTableDice] = useState<BoardDiceState | undefined>(undefined);

  const boardRef = useRef<ArenaBoardHandle | null>(null);
  const playedCueRef = useRef<string | null>(null);
  const lastCheckIdRef = useRef<string | null>(camp.check?.id ?? null);
  const diceTimersRef = useRef<number[]>([]);

  const activeHeroId = useMemo(() => {
    if (mode === "coop") {
      return controlledHeroId ?? party[0]?.id ?? null;
    }
    if (soloSelectedHeroId && party.some((h) => h.id === soloSelectedHeroId)) {
      return soloSelectedHeroId;
    }
    return party[0]?.id ?? null;
  }, [mode, controlledHeroId, soloSelectedHeroId, party]);

  const activeHero = useMemo(
    () => party.find((h) => h.id === activeHeroId) ?? null,
    [party, activeHeroId],
  );

  const previewCombat = useMemo(
    () => buildCampPreviewCombat(stage, camp, party, companions),
    [stage, camp, party, companions],
  );

  const heroStances = useMemo(() => {
    const map: Record<string, HeroSceneStance> = {};
    for (const [id, placement] of Object.entries(camp.placements)) {
      map[id] = placement.stance;
    }
    return map;
  }, [camp.placements]);

  const visionProjection = useMemo(() => {
    if (mode === "coop" && externalVision) return externalVision;
    return projectCampVisionForViewer(stage, camp, party, {
      mode: mode === "coop" ? "individual" : soloVisionMode,
      viewerHeroId: activeHeroId,
    });
  }, [mode, externalVision, stage, camp, party, soloVisionMode, activeHeroId]);

  const eligibleViewerCue = useMemo(() => {
    if (mode === "coop") {
      if (!externalCue) return null;
      return {
        ...externalCue,
        ...(ambientCaptions && camp.activeCue?.accessibleAmbientText
          ? { accessibleAmbientText: camp.activeCue.accessibleAmbientText }
          : {}),
      };
    }
    const watchIds = party
      .filter((h) => camp.placements[h.id]?.stance === "watch")
      .map((h) => h.id);
    return projectCampCueForViewer(camp, watchIds, ambientCaptions);
  }, [mode, externalCue, ambientCaptions, camp, party]);

  const liveCue = useMemo<EphemeralCueBroadcast | null>(() => {
    if (!eligibleViewerCue) return null;
    return {
      ...eligibleViewerCue,
      cueOccurrenceId:
        replayNonce > 0
          ? `${eligibleViewerCue.cueOccurrenceId}:replay:${replayNonce}`
          : eligibleViewerCue.cueOccurrenceId,
    };
  }, [eligibleViewerCue, replayNonce]);

  // Play real spatialized twig-snap / dry-leaves sound when night-watch cue triggers
  useEffect(() => {
    if (!eligibleViewerCue?.soundId || muted) return;
    const playKey = `${eligibleViewerCue.cueOccurrenceId}:${replayNonce}`;
    if (playedCueRef.current === playKey) return;
    playedCueRef.current = playKey;
    unlockSceneAudio();
    playSceneCueSound(eligibleViewerCue.soundId, {
      pan: panForBoardOrigin(eligibleViewerCue.origin, stage.encounter.map.width),
      volume: 0.72,
      eventId: playKey,
    });
  }, [eligibleViewerCue, replayNonce, muted, stage.encounter.map.width]);

  // Trigger 3D d20 roll on board when a real perception check completes
  useEffect(() => {
    const check = camp.check;
    if (!check || check.id === lastCheckIdRef.current) return;
    lastCheckIdRef.current = check.id;
    for (const id of diceTimersRef.current) window.clearTimeout(id);
    diceTimersRef.current = [];
    const checkHero = party.find((h) => h.id === check.heroId);
    const rollerOwnerId = checkHero?.ownerId;
    const customization =
      mode === "coop" && rollerOwnerId
        ? you && rollerOwnerId === you
          ? myDiceStyle
          : (diceStylesByUserId?.[rollerOwnerId] ?? null)
        : myDiceStyle;
    setTableDice({
      key: check.id,
      throws: [{ sides: 20, value: check.d20, kind: "attack" }],
      fading: false,
      customization,
    });
    const fadeId = window.setTimeout(() => {
      setTableDice((cur) => (cur && cur.key === check.id ? { ...cur, fading: true } : cur));
      const clearId = window.setTimeout(() => {
        setTableDice((cur) => (cur && cur.key === check.id ? undefined : cur));
      }, 360);
      diceTimersRef.current.push(clearId);
    }, 2200);
    diceTimersRef.current.push(fadeId);
  }, [camp.check, party, mode, you, myDiceStyle, diceStylesByUserId]);

  useEffect(() => {
    return () => {
      for (const id of diceTimersRef.current) window.clearTimeout(id);
      stopAllAmbientLoops();
      disposeSceneAudio();
    };
  }, []);

  const canMoveNow = camp.phase !== "ambush_ready" && !busy;

  const highlights = useMemo<HighlightSquare[]>(() => {
    if (!canMoveNow || !activeHeroId) return [];
    const placement = camp.placements[activeHeroId];
    if (!placement) return [];
    const walls = new Set(stage.encounter.map.walls);
    const occupied = new Set(
      Object.values(camp.placements)
        .filter((p) => p.heroId !== activeHeroId)
        .map((p) => `${p.position.x},${p.position.y}`),
    );
    const out: HighlightSquare[] = [];
    for (let dy = -3; dy <= 3; dy += 1) {
      for (let dx = -3; dx <= 3; dx += 1) {
        if (dx === 0 && dy === 0) continue;
        const x = placement.position.x + dx;
        const y = placement.position.y + dy;
        if (x < 0 || y < 0 || x >= stage.encounter.map.width || y >= stage.encounter.map.height) {
          continue;
        }
        const key = `${x},${y}`;
        if (walls.has(key) || occupied.has(key)) continue;
        out.push({ x, y, tone: "move" });
      }
    }
    return out;
  }, [canMoveNow, activeHeroId, camp.placements, stage.encounter.map]);

  const watchHeroes = party.filter((h) => camp.placements[h.id]?.stance === "watch");
  const sleepingHeroes = party.filter((h) => camp.placements[h.id]?.stance === "sleeping");
  const seatedHeroes = party.filter((h) => camp.placements[h.id]?.stance === "seated");

  const canActAsWatch =
    camp.phase === "watch_cue" &&
    Boolean(camp.activeCue) &&
    (mode === "solo"
      ? watchHeroes.length > 0
      : Boolean(activeHeroId && camp.activeCue?.eligibleHeroIds.includes(activeHeroId)));

  const activeLightIds = useMemo(() => {
    if (!activeHero) return new Set<HeroLightItemId>();
    if (mode === "coop" && externalLightIds) return new Set(externalLightIds);
    return new Set(getHeroActiveLightIds(camp.vision, activeHero.id));
  }, [mode, externalLightIds, camp.vision, activeHero]);

  const activeHeroLights = useMemo(
    () => (activeHero ? heroOwnedLightItems(activeHero) : []),
    [activeHero],
  );

  function canControlHero(heroId: string): boolean {
    if (busy || camp.phase === "ambush_ready") return false;
    return mode === "solo" ? true : heroId === controlledHeroId;
  }

  function toggleAmbience() {
    unlockSceneAudio();
    if (ambienceOn) {
      stopAllAmbientLoops();
      setAmbienceOn(false);
    } else {
      startAmbientLoop("campfire-loop", 0.34);
      startAmbientLoop("night-forest-loop", 0.22);
      setAmbienceOn(true);
    }
  }

  function handleOpenPerceiveModal() {
    unlockSceneAudio();
    const defaultWatchHero =
      mode === "coop"
        ? activeHeroId
        : watchHeroes.find((h) => h.id === activeHeroId)?.id ?? watchHeroes[0]?.id ?? null;
    if (!defaultWatchHero) return;
    setPerceiveModal({
      heroId: defaultWatchHero,
      step: "quiz",
      skillId: camp.activeCue?.cueId === "camp-bush-rustle" ? "spot" : "listen",
    });
  }

  function handleReplayCue() {
    unlockSceneAudio();
    setReplayNonce((n) => n + 1);
  }

  function handleSubmitRoll() {
    if (!perceiveModal) return;
    onPerceive({
      heroId: perceiveModal.heroId,
      skillId: perceiveModal.skillId,
      ...(perceiveModal.stimulusChoiceId
        ? { stimulusChoiceId: perceiveModal.stimulusChoiceId }
        : {}),
      ...(perceiveModal.accessibleBypass ? { accessibleBypass: true } : {}),
    });
    setPerceiveModal(null);
  }

  const activePlacement = activeHeroId ? camp.placements[activeHeroId] : undefined;

  return (
    <main className="relative grid h-[calc(100dvh-65px)] min-h-[38rem] w-full grid-cols-1 grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden bg-[#0c0f14]">
      {/* Fullscreen 3D Campfire Clearing */}
      <div className="absolute inset-0">
        <ArenaBoard3D
          ref={boardRef}
          combat={previewCombat}
          scenePreset="camp-night"
          sceneMode="exploration"
          heroStances={heroStances}
          liveCue={liveCue}
          vision={visionProjection}
          dice={tableDice}
          resetEpoch={presentationEpoch}
          selectedId={activeHeroId ?? undefined}
          highlights={highlights}
          canDragCurrent={canMoveNow && Boolean(activeHeroId && canControlHero(activeHeroId))}
          fx={[]}
          onSquare={(pos) => {
            unlockSceneAudio();
            if (activeHeroId && canControlHero(activeHeroId)) {
              onMoveHero(activeHeroId, pos);
            }
          }}
          onToken={(id) => {
            unlockSceneAudio();
            if (mode === "solo" && party.some((h) => h.id === id)) {
              setSoloSelectedHeroId(id);
            }
          }}
          onDrop={(pos) => {
            if (!activeHeroId || !canControlHero(activeHeroId)) return false;
            onMoveHero(activeHeroId, pos);
            return true;
          }}
          onDropToken={(id, pos) => {
            if (!canControlHero(id)) return false;
            if (mode === "solo") setSoloSelectedHeroId(id);
            onMoveHero(id, pos);
            return true;
          }}
        />
      </div>

      {/* Top HUD Bar */}
      <div className="pointer-events-none relative row-start-1 z-20 flex flex-wrap items-start justify-between gap-2 p-3 sm:p-4">
        <div className="pointer-events-auto flex flex-wrap items-center gap-2 rounded-2xl border border-[#3a2a1c] bg-[#140f0c]/90 px-3.5 py-2 backdrop-blur-md">
          <button
            type="button"
            onClick={onExit}
            className="text-xs text-[#b9a48a] hover:text-[#f3e6d0]"
          >
            ← {exitLabel}
          </button>
          <span className="text-[#3a2a1c]">|</span>
          <div>
            <p className="text-xs font-semibold text-[#f3e6d0]">
              Cap. {chapter.number} · {stage.title}
            </p>
            <p className="text-[11px] text-[#b9a48a]">
              {watchHeroes.length > 0
                ? `Vigia: ${watchHeroes.map((h) => h.name).join(", ")}`
                : "Nenhum vigia designado"}{" "}
              · {sleepingHeroes.length} dormindo · {seatedHeroes.length} sentado(s)
            </p>
          </div>
          <span
            data-testid="camp-vision-pill"
            className="rounded-full border border-[#5d7ba3]/50 bg-[#141d29] px-2.5 py-0.5 text-[11px] font-medium text-[#b8d2f4]"
          >
            {visionProjection.observerSummary.heroName
              ? `${visionProjection.observerSummary.heroName} · `
              : "Visão do grupo · "}
            {visionProjection.observerSummary.badges.join(" · ")}
          </span>
        </div>

        <div className="pointer-events-auto flex flex-wrap items-center gap-2">
          {mode === "solo" && (
            <button
              type="button"
              onClick={() =>
                setSoloVisionMode((m) => (m === "individual" ? "party" : "individual"))
              }
              className="rounded-full border border-[#5d7ba3]/50 bg-[#141d29]/90 px-3 py-1.5 text-xs text-[#d7e6fa] hover:border-[#9fc1eb]"
            >
              {soloVisionMode === "individual" ? "Visão individual" : "Visão do grupo"}
            </button>
          )}
          <button
            type="button"
            onClick={toggleAmbience}
            aria-pressed={ambienceOn}
            className={`rounded-full border px-3 py-1.5 text-xs ${
              ambienceOn
                ? "border-[#d4a054] bg-[#2a1d14] text-[#f0c36a]"
                : "border-[#57402a] bg-[#140f0c]/90 text-[#e6d7be]"
            }`}
          >
            {ambienceOn ? "Ambiente ativo" : "Som da fogueira"}
          </button>
          <button
            type="button"
            aria-pressed={muted}
            onClick={() => {
              const next = !muted;
              setSceneMuted(next);
              setMuted(next);
              if (next) {
                stopAllAmbientLoops();
                setAmbienceOn(false);
              } else {
                unlockSceneAudio();
              }
            }}
            className="rounded-full border border-[#57402a] bg-[#140f0c]/90 px-3 py-1.5 text-xs text-[#e6d7be]"
          >
            {muted ? "Ativar áudio" : "Silenciar"}
          </button>
          <button
            type="button"
            onClick={() => setStoryOpen((v) => !v)}
            className="rounded-full border border-[#57402a] bg-[#140f0c]/90 px-3 py-1.5 text-xs text-[#d4a054] hover:border-[#d4a054]"
          >
            {storyOpen ? "Ocultar história" : "Narração"}
          </button>
          <button
            type="button"
            onClick={() => boardRef.current?.resetCamera()}
            className="rounded-full border border-[#3a2a1c] bg-[#140f0c]/88 px-3 py-1.5 text-xs text-[#e6d7be] hover:border-[#d4a054]/60"
          >
            Centralizar câmera
          </button>
        </div>
      </div>

      {/* Collapsible Narrative Overlay */}
      {storyOpen && (
        <aside className="relative row-start-2 z-30 ml-3 mt-1 max-h-full w-96 max-w-[calc(100vw-24px)] self-start overflow-y-auto rounded-2xl border border-[#d4a054]/40 bg-[#140f0c]/94 p-4 text-xs leading-6 text-[#e6d7be] shadow-2xl backdrop-blur-md">
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#c45c26]">
            {stage.title}
          </p>
          <div className="mt-2 space-y-2.5">
            {stage.prose.map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </div>
        </aside>
      )}

      {/* Center Status / Feedback Banners */}
      <div className="pointer-events-none relative row-start-2 z-20 flex flex-col items-center justify-end gap-2 px-4 pb-2">
        {error && (
          <div
            role="alert"
            className="pointer-events-auto max-w-xl rounded-xl border border-[#e08a7a]/60 bg-[#3a1612]/95 px-4 py-2 text-xs text-[#ffe2db] shadow-xl"
          >
            {error}
          </div>
        )}

        {camp.lastFeedback && (
          <div
            role="status"
            className="pointer-events-auto max-w-xl rounded-xl border border-[#d4a054]/60 bg-[#221710]/95 px-4 py-2 text-xs text-[#f3e6d0] shadow-xl"
          >
            {camp.lastFeedback}
          </div>
        )}

        {ambientCaptions && eligibleViewerCue?.accessibleAmbientText && (
          <div
            aria-live="polite"
            className="pointer-events-auto max-w-xl rounded-full border border-[#d4a054]/50 bg-[#140f0c]/90 px-4 py-1.5 text-xs text-[#f0c36a] shadow-lg backdrop-blur-sm"
          >
            Legenda de ambiente: {eligibleViewerCue.accessibleAmbientText}
          </div>
        )}

        {camp.outcomeNotice && (
          <div
            data-testid="camp-outcome-notice"
            className={`pointer-events-auto max-w-2xl rounded-2xl border px-4 py-2.5 text-xs leading-5 shadow-2xl backdrop-blur-md ${
              camp.phase === "alerted"
                ? "border-[#4b8a5b]/70 bg-[#122619]/95 text-[#dff5e6]"
                : camp.phase === "ambush_ready"
                  ? "border-[#c45c26]/70 bg-[#2a1510]/95 text-[#fde2d8]"
                  : "border-[#d4a054]/50 bg-[#16100c]/92 text-[#f3e6d0]"
            }`}
          >
            {camp.check && (
              <p className="mb-1 text-[11px] font-semibold text-[#f0c36a]">
                {camp.check.heroName} · {camp.check.skillName}: d20 ({camp.check.d20}){" "}
                {formatSigned(camp.check.sheetBonus)}
                {camp.check.stancePenalty !== 0 ? ` ${camp.check.stancePenalty}` : ""} ={" "}
                {camp.check.total} vs CD {camp.check.dc} (
                {camp.check.success ? "Sucesso" : "Fracasso"})
              </p>
            )}
            <p>{camp.outcomeNotice}</p>
          </div>
        )}
      </div>

      {/* Perception Attention Challenge & Real Listen/Spot Roll Modal */}
      {perceiveModal && camp.phase === "watch_cue" && camp.activeCue && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Desafio de atenção e teste de percepção"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
        >
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-[#d4a054]/60 bg-[#140f0c]/98 p-5 text-xs text-[#e6d7be] shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#c45c26]">
                  Vigília noturna · Percepção
                </p>
                <h2 className="mt-0.5 text-base font-semibold text-[#f3e6d0]">
                  {perceiveModal.step === "quiz"
                    ? "O que chamou sua atenção na mata?"
                    : "Rolar teste de Ouvir ou Observar"}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setPerceiveModal(null)}
                className="rounded-full bg-white/10 px-2 py-0.5 text-xs text-[#e6d7be] hover:bg-white/20"
              >
                ×
              </button>
            </div>

            {perceiveModal.step === "quiz" ? (
              <div className="space-y-3">
                <p className="text-[#b9a48a]">
                  Identifique o sinal ouvido ou visto na orla da clareira para fazer seu teste real
                  de perícia. Não há limite de tempo.
                </p>
                <div className="grid grid-cols-1 gap-2">
                  {camp.activeCue.quizChoices.map((choice) => (
                    <button
                      key={choice.id}
                      type="button"
                      onClick={() =>
                        setPerceiveModal({
                          ...perceiveModal,
                          step: "roll",
                          stimulusChoiceId: choice.id,
                          accessibleBypass: false,
                        })
                      }
                      className="rounded-xl border border-[#57402a] bg-[#1e1510] px-3.5 py-2.5 text-left text-xs text-[#f3e6d0] hover:border-[#d4a054]"
                    >
                      {choice.label}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#3a2a1c] pt-3">
                  <button
                    type="button"
                    onClick={handleReplayCue}
                    className="rounded-full border border-[#57402a] bg-[#221812] px-3 py-1.5 text-[11px] text-[#d4a054] hover:border-[#d4a054]"
                  >
                    Ouvir novamente
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setPerceiveModal({
                        ...perceiveModal,
                        step: "roll",
                        accessibleBypass: true,
                      })
                    }
                    className="rounded-full border border-[#5d7ba3]/60 bg-[#141d29] px-3 py-1.5 text-[11px] text-[#b8d2f4] hover:border-[#9fc1eb]"
                  >
                    Sem áudio? Ir direto ao teste
                  </button>
                </div>
              </div>
            ) : (
              (() => {
                const hero = party.find((h) => h.id === perceiveModal.heroId);
                const summary = hero ? summarizeBuild(hero) : null;
                const listenBonus = summary?.skills.find((s) => s.id === "listen")?.total ?? 0;
                const spotBonus = summary?.skills.find((s) => s.id === "spot")?.total ?? 0;
                return (
                  <div className="space-y-3">
                    {mode === "solo" && watchHeroes.length > 1 && (
                      <div className="flex flex-wrap gap-1.5">
                        {watchHeroes.map((member) => (
                          <button
                            key={member.id}
                            type="button"
                            onClick={() =>
                              setPerceiveModal({ ...perceiveModal, heroId: member.id })
                            }
                            className={`rounded-full border px-2.5 py-1 text-[11px] ${
                              member.id === perceiveModal.heroId
                                ? "border-[#d4a054] bg-[#2a1d14] text-[#f3e6d0]"
                                : "border-[#3a2a1c] bg-[#1a120e] text-[#b9a48a]"
                            }`}
                          >
                            {member.name}
                          </button>
                        ))}
                      </div>
                    )}
                    <p className="text-[#b9a48a]">
                      Herói de guarda: <strong className="text-[#f3e6d0]">{hero?.name}</strong>
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setPerceiveModal({ ...perceiveModal, skillId: "listen" })}
                        className={`rounded-xl border px-3 py-2.5 text-left ${
                          perceiveModal.skillId === "listen"
                            ? "border-[#c45c26] bg-[#261710] text-[#f3e6d0]"
                            : "border-[#3a2a1c] bg-[#1a120e] text-[#b9a48a]"
                        }`}
                      >
                        <span className="block font-semibold">Ouvir</span>
                        <span className="text-[11px] text-[#d4a054]">
                          {formatSigned(listenBonus)} (ficha)
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPerceiveModal({ ...perceiveModal, skillId: "spot" })}
                        className={`rounded-xl border px-3 py-2.5 text-left ${
                          perceiveModal.skillId === "spot"
                            ? "border-[#c45c26] bg-[#261710] text-[#f3e6d0]"
                            : "border-[#3a2a1c] bg-[#1a120e] text-[#b9a48a]"
                        }`}
                      >
                        <span className="block font-semibold">Observar</span>
                        <span className="text-[11px] text-[#d4a054]">
                          {formatSigned(spotBonus)} (ficha)
                        </span>
                      </button>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setPerceiveModal({ ...perceiveModal, step: "quiz" })}
                        className="text-[11px] text-[#8f7b65] hover:text-[#e6d7be]"
                      >
                        ← Voltar às opções
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleSubmitRoll}
                        className="rounded-full bg-[#c45c26] px-4 py-2 text-xs font-semibold text-white hover:bg-[#d46b2c] disabled:opacity-50"
                      >
                        Rolar {perceiveModal.skillId === "listen" ? "Ouvir" : "Observar"}
                      </button>
                    </div>
                  </div>
                );
              })()
            )}
          </div>
        </div>
      )}

      {/* Bottom Camp Command Bar */}
      <div className="pointer-events-none relative row-start-3 z-20 p-3 sm:p-4">
        <div className="pointer-events-auto mx-auto flex max-w-6xl flex-col gap-3 rounded-2xl border border-[#3a2a1c] bg-[#140f0c]/92 p-3 shadow-2xl backdrop-blur-md">
          {/* Row 1: Party roster + Posture controls for controlled hero */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex max-w-full items-center gap-2 overflow-x-auto">
              {party.map((hero) => {
                const placement = camp.placements[hero.id];
                const stance = placement?.stance ?? "awake";
                const isSelected = hero.id === activeHeroId;
                const controllable = canControlHero(hero.id);
                return (
                  <button
                    key={hero.id}
                    type="button"
                    onClick={() => {
                      unlockSceneAudio();
                      if (mode === "solo") setSoloSelectedHeroId(hero.id);
                    }}
                    className={`flex shrink-0 items-center gap-2 rounded-xl border px-2.5 py-1.5 text-left text-xs transition ${
                      isSelected
                        ? "border-[#d4a054] bg-[#261b12]"
                        : "border-[#3a2a1c] bg-[#1a120e]"
                    } ${!controllable && mode === "coop" ? "cursor-default opacity-85" : ""}`}
                  >
                    <div>
                      <span className="block font-semibold text-[#f3e6d0]">
                        {hero.name}
                        {mode === "coop" && hero.id === controlledHeroId ? " (você)" : ""}
                      </span>
                      <span className="text-[10px] text-[#b9a48a]">
                        {shortRaceVisionTag(hero.raceId)} · ({placement?.position.x},
                        {placement?.position.y})
                      </span>
                    </div>
                    <span
                      className={`rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${STANCE_BADGE[stance]}`}
                    >
                      {STANCE_LABEL[stance]}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Active Hero Posture Buttons */}
            {activeHero && activePlacement && canControlHero(activeHero.id) && (
              <div
                aria-label={`Postura de ${activeHero.name}`}
                className="flex flex-wrap items-center gap-1.5"
              >
                <span className="mr-1 text-[11px] text-[#b9a48a]">
                  Postura ({activeHero.name}):
                </span>
                {STANCE_BUTTONS.map((btn) => {
                  const disabled =
                    busy ||
                    camp.phase === "ambush_ready" ||
                    (camp.phase === "alerted" && btn.stance === "sleeping");
                  const active = activePlacement.stance === btn.stance;
                  return (
                    <button
                      key={btn.stance}
                      type="button"
                      disabled={disabled}
                      title={btn.hint}
                      aria-pressed={active}
                      onClick={() => {
                        unlockSceneAudio();
                        onSetStance(activeHero.id, btn.stance);
                      }}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition disabled:opacity-45 ${
                        active
                          ? STANCE_BADGE[btn.stance]
                          : "border-[#3a2a1c] bg-[#1c140f] text-[#d4c4b0] hover:border-[#d4a054]/60"
                      }`}
                    >
                      {btn.label}
                    </button>
                  );
                })}
                {activeHeroLights.map((item) => {
                  const lit = activeLightIds.has(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={busy}
                      onClick={() => onToggleLight(activeHero.id, item.id, !lit)}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${
                        lit
                          ? "border-[#f0c36a] bg-[#362211] text-[#ffebcb]"
                          : "border-[#57402a] bg-[#1c140f] text-[#d4a054]"
                      }`}
                    >
                      {lit ? `Apagar ${item.label}` : `Acender ${item.label}`}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Row 2: Night Watch / Perception / Fight or Withdraw Phase Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-[#3a2a1c] pt-2.5">
            <label
              htmlFor="camp-ambient-captions"
              className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-[#b9a48a]"
              title="Acessibilidade: mostra legenda textual dos sinais sonoros da mata"
            >
              <input
                id="camp-ambient-captions"
                name="ambientCaptions"
                type="checkbox"
                checked={ambientCaptions}
                onChange={(e) => setAmbientCaptions(e.target.checked)}
                className="h-3.5 w-3.5 accent-[#c45c26]"
              />
              <span>Legendas de ambiente</span>
            </label>

            <div className="flex flex-wrap items-center gap-2">
              {camp.phase === "setup" &&
                (canLead ? (
                  <>
                    {watchHeroes.length === 0 && (
                      <span className="text-[11px] text-[#f09b6c]">
                        Sem vigia: o acampamento poderá ser emboscado.
                      </span>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        unlockSceneAudio();
                        onStartNightWatch();
                      }}
                      className="rounded-full bg-[#c45c26] px-4 py-2 text-xs font-semibold text-white hover:bg-[#d46b2c] disabled:opacity-50"
                    >
                      Iniciar vigília da noite
                    </button>
                  </>
                ) : (
                  <span className="text-xs text-[#b9a48a]">
                    Ajuste sua posição e postura. Aguardando o anfitrião iniciar a vigília.
                  </span>
                ))}

              {camp.phase === "watch_cue" &&
                (canActAsWatch ? (
                  <>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleReplayCue}
                      className="rounded-full border border-[#57402a] bg-[#221812] px-3.5 py-2 text-xs text-[#d4a054] hover:border-[#d4a054]"
                    >
                      Ouvir novamente
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleOpenPerceiveModal}
                      className="rounded-full bg-[#c45c26] px-4 py-2 text-xs font-semibold text-white hover:bg-[#d46b2c] disabled:opacity-50"
                    >
                      Percebi algo!
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={onIgnoreCue}
                      className="rounded-full border border-[#57402a] bg-[#1a120e] px-3.5 py-2 text-xs text-[#b9a48a] hover:text-[#f3e6d0]"
                    >
                      Ignorar ruído
                    </button>
                  </>
                ) : (
                  <span className="text-xs text-[#b9a48a]">
                    A noite segue em vigília… aguardando quem está de guarda reagir.
                  </span>
                ))}

              {camp.phase === "alerted" &&
                (canLead ? (
                  <>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={onEvade}
                      className="rounded-full border border-[#4b8a5b]/70 bg-[#172b1e] px-4 py-2 text-xs font-semibold text-[#9de6b1] hover:border-[#9de6b1] disabled:opacity-50"
                    >
                      Recuar até a ponte (evitar confronto · sem XP)
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={onStartCombat}
                      className="rounded-full bg-[#c45c26] px-4 py-2 text-xs font-semibold text-white hover:bg-[#d46b2c] disabled:opacity-50"
                    >
                      Enfrentar batedores (Iniciar combate)
                    </button>
                  </>
                ) : (
                  <span className="text-xs text-[#9de6b1]">
                    Grupo alertado! Aguardando o anfitrião decidir entre enfrentar ou recuar à
                    ponte.
                  </span>
                ))}

              {camp.phase === "ambush_ready" &&
                (canLead ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={onStartCombat}
                    className="rounded-full bg-[#9b3523] px-5 py-2 text-xs font-semibold text-[#ffe8e0] hover:bg-[#b53e29] disabled:opacity-50"
                  >
                    Entrar em combate
                  </button>
                ) : (
                  <span className="text-xs text-[#f09b6c]">
                    Batedores cercaram o acampamento! Aguardando o anfitrião iniciar o combate.
                  </span>
                ))}
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
