"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { ArenaBoard3D, type ArenaBoardHandle } from "@/components/ArenaBoard3D";
import { ArenaClient } from "@/components/ArenaClient";
import { useMyDiceStyle } from "@/lib/client/dice-style";
import type { BoardDiceState } from "@/lib/dice3d/board-dice";
import { stepMonsterAction } from "@/lib/ai/tactics";
import { defaultPilotParty } from "@/lib/campaign/party";
import {
  EMPTY_CHARACTERS,
  ensureCharacters,
  loadCharacters,
  subscribeCharacters,
} from "@/lib/client/characters";
import { getRace } from "@/lib/data/srd/races";
import { applyPlayerAction } from "@/lib/game/arena-session";
import { summarizeBuild } from "@/lib/game/build-character";
import { formatSigned } from "@/lib/game/labels";
import {
  disposeSceneAudio,
  setSceneMuted,
  setEffectVolume,
  panForBoardOrigin,
  playSceneCueSound,
  setAmbientLoopVolume,
  startAmbientLoop,
  stopAllAmbientLoops,
  stopAmbientLoop,
  unlockSceneAudio,
} from "@/lib/audio/scene-cues";
import type { SoundCatalogEntry } from "@/lib/audio/sound-catalog";
import { currentActor, expirePendingRolls } from "@/lib/rules/combat/engine";
import { hasBlockingPendingRolls } from "@/lib/rules/interactive-rolls";
import { canAct } from "@/lib/rules/conditions";
import type { CombatAction, CombatState, HighlightSquare, Position } from "@/lib/rules/types";
import {
  LIGHT_SOURCE_PRESETS,
  accumulateExplored,
  buildViewerVisionProjection,
  createInitialSessionVisionState,
  decodeExploredBitset,
  encodeExploredBitset,
  resolveVisionProfile,
  type AmbientLightLevel,
  type LightSource,
  type ViewerVisionProjection,
  type VisionObserver,
} from "@/lib/rules/vision";
import {
  CAMPFIRE_CELL,
  CAMP_SCENE_CUES,
  NEUTRAL_NO_PERCEPTION_MESSAGE,
  alertCampParty,
  buildPerceptionQuizChoices,
  buildSceneCombatPreview,
  buildSoundCueSpec,
  createCampSceneState,
  declarePerceived,
  fireSceneCue,
  isCellWalkableInScene,
  moveSceneHero,
  projectCueForViewer,
  resolveScenePerceptionCheck,
  setHeroStance,
  transitionSceneToCombat,
  type CueAudience,
  type EphemeralCueBroadcast,
  type HeroSceneStance,
  type SceneCheckRecord,
  type SceneCueSpec,
  type TableSceneState,
} from "@/lib/tabletop/scene";
import {
  ORIGIN_PRESETS,
  SoundboardPanel,
  type OriginPresetId,
  type SoundFireMode,
} from "./SoundboardPanel";

const STANCE_LABEL: Record<HeroSceneStance, string> = {
  watch: "De guarda",
  awake: "Acordado",
  seated: "Sentado",
  sleeping: "Dormindo",
};

const STANCE_BADGE: Record<HeroSceneStance, string> = {
  watch: "border-[#d4a054]/70 bg-[#2e2012] text-[#f0c36a]",
  awake: "border-[#4b8a5b]/60 bg-[#172b1e] text-[#9de6b1]",
  seated: "border-[#c45c26]/65 bg-[#2a1911] text-[#f4b183]",
  sleeping: "border-[#4a5568]/60 bg-[#181d26] text-[#a3b8d9]",
};

type AudienceChoice = "watch_only" | "awake_only" | "all";
type FogLens = "hero" | "party" | "gm-contour" | "gm-free";
type SensePresetOverride = "sheet" | "human" | "elf" | "dwarf";

function shortRaceVisionTag(raceId: string): string {
  try {
    const race = getRace(raceId);
    if (race.vision.darkvisionFeet > 0) return `${race.name} · Escuro 18m`;
    if (race.vision.lowLightMultiplier >= 2) return `${race.name} · Penumbra ×2`;
    return race.name;
  } catch {
    return raceId;
  }
}

function monstersActing(combat: CombatState | null): boolean {
  if (
    !combat ||
    combat.status !== "active" ||
    combat.pendingAoo ||
    hasBlockingPendingRolls(combat) ||
    combat.initiative.length === 0
  ) {
    return false;
  }
  const actor = currentActor(combat);
  return actor.team === "monsters" && canAct(actor);
}

export function CampSceneClient({ returnHref = "/mesa" }: { returnHref?: string }) {
  const savedRoster = useSyncExternalStore(
    subscribeCharacters,
    loadCharacters,
    () => EMPTY_CHARACTERS,
  );

  const [scene, setScene] = useState<TableSceneState>(() =>
    createCampSceneState(defaultPilotParty(), 7701),
  );
  const [selectedHeroId, setSelectedHeroId] = useState<string | null>(null);
  const [gmOpen, setGmOpen] = useState(true);
  const [audienceChoice, setAudienceChoice] = useState<AudienceChoice>("watch_only");
  const [shadowOpacity, setShadowOpacity] = useState(0.16);
  const [ambientCaptions, setAmbientCaptions] = useState(false);
  const [liveCue, setLiveCue] = useState<EphemeralCueBroadcast | null>(null);
  const [ambientTicker, setAmbientTicker] = useState<string | null>(null);
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);
  const [pendingCheckModal, setPendingCheckModal] = useState<{
    cueOccurrenceId: string;
    heroId: string;
    skillId: "listen" | "spot" | "search";
    step: "confirm" | "roll";
  } | null>(null);
  const [delayedCueLabel, setDelayedCueLabel] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState(0);
  const [combat, setCombat] = useState<CombatState | null>(null);
  const [combatError, setCombatError] = useState<string | null>(null);
  const [presenting, setPresenting] = useState(false);

  const { style: myDiceStyle } = useMyDiceStyle();
  const [appliedSavedRoster, setAppliedSavedRoster] = useState(false);
  const [tableDice, setTableDice] = useState<BoardDiceState | undefined>(undefined);
  const [rollingCheck, setRollingCheck] = useState<SceneCheckRecord | null>(null);

  const [muted, setMuted] = useState(false);
  const [effectVolume, setEffects] = useState(1);
  const diceAudio = useRef<HTMLAudioElement | null>(null);

  // Soundboard state
  const [activeLoops, setActiveLoops] = useState<Set<string>>(() => new Set());
  const [ambientVolume, setAmbientVolume] = useState(0.32);
  const [soundFireMode, setSoundFireMode] = useState<SoundFireMode>("perception");
  const [originPreset, setOriginPreset] = useState<OriginPresetId>("north");
  const [customOrigin, setCustomOrigin] = useState<Position>({ x: 7, y: 1 });
  const [pickingOrigin, setPickingOrigin] = useState(false);

  // Cloud of War & D&D 3.5 vision preview state
  const [fogLens, setFogLens] = useState<FogLens>("hero");
  const [senseOverride, setSenseOverride] = useState<SensePresetOverride>("sheet");
  const [ambientLight, setAmbientLight] = useState<AmbientLightLevel>("darkness");
  const [campfireLit, setCampfireLit] = useState(true);
  const [heroTorchActive, setHeroTorchActive] = useState(false);
  const [exploredByKey, setExploredByKey] = useState<Record<string, string>>({});

  const boardRef = useRef<ArenaBoardHandle | null>(null);
  const delayTimerRef = useRef<number | null>(null);
  const diceTimersRef = useRef<number[]>([]);
  const lastEmptyClickRef = useRef(0);

  useEffect(() => {
    void ensureCharacters();
  }, []);

  const canUseSavedRoster = savedRoster.length > 0 && !appliedSavedRoster;

  useEffect(() => {
    const timer = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    return () => {
      if (delayTimerRef.current !== null) {
        window.clearTimeout(delayTimerRef.current);
      }
      for (const id of diceTimersRef.current) {
        window.clearTimeout(id);
      }
      diceAudio.current?.pause();
      disposeSceneAudio();
    };
  }, []);

  const combatBusy = monstersActing(combat);
  useEffect(() => {
    if (!combat || !combatBusy || presenting) return;
    const timer = window.setTimeout(() => {
      setCombat((current) => {
        if (!current || !monstersActing(current)) return current;
        return stepMonsterAction(current);
      });
    }, 340);
    return () => window.clearTimeout(timer);
  }, [combat, combatBusy, presenting]);

  const effectiveSelectedHeroId = useMemo(() => {
    if (selectedHeroId && scene.party.some((h) => h.id === selectedHeroId)) {
      return selectedHeroId;
    }
    const watch = Object.values(scene.placements).find((p) => p.stance === "watch");
    return watch?.heroId ?? scene.party[0]?.id ?? null;
  }, [selectedHeroId, scene.party, scene.placements]);

  const activeOrigin: Position = useMemo(() => {
    if (originPreset === "custom") return customOrigin;
    return ORIGIN_PRESETS[originPreset].pos;
  }, [originPreset, customOrigin]);

  const previewCombat = useMemo(() => buildSceneCombatPreview(scene), [scene]);

  const heroStances = useMemo(() => {
    const map: Record<string, HeroSceneStance> = {};
    for (const [id, placement] of Object.entries(scene.placements)) {
      map[id] = placement.stance;
    }
    return map;
  }, [scene.placements]);

  const activeExploredKey =
    fogLens === "hero"
      ? `${effectiveSelectedHeroId ?? "none"}:${senseOverride}`
      : "party";

  const visionProjection: ViewerVisionProjection = useMemo(() => {
    const lightSources: LightSource[] = [
      {
        id: "camp-campfire",
        label: LIGHT_SOURCE_PRESETS.campfire.label,
        kind: "campfire",
        anchor: { kind: "cell", position: { ...CAMPFIRE_CELL } },
        brightFeet: LIGHT_SOURCE_PRESETS.campfire.brightFeet,
        dimFeet: LIGHT_SOURCE_PRESETS.campfire.dimFeet,
        active: campfireLit,
        colorHex: LIGHT_SOURCE_PRESETS.campfire.colorHex,
      },
    ];
    if (heroTorchActive && effectiveSelectedHeroId) {
      lightSources.push({
        id: "camp-hero-torch",
        label: LIGHT_SOURCE_PRESETS.torch.label,
        kind: "torch",
        anchor: { kind: "actor", actorId: effectiveSelectedHeroId },
        brightFeet: LIGHT_SOURCE_PRESETS.torch.brightFeet,
        dimFeet: LIGHT_SOURCE_PRESETS.torch.dimFeet,
        active: true,
        colorHex: LIGHT_SOURCE_PRESETS.torch.colorHex,
      });
    }

    const actorPositions = new Map<string, Position>();
    for (const [heroId, placement] of Object.entries(scene.placements)) {
      actorPositions.set(heroId, placement.position);
    }

    const enabled = fogLens !== "gm-free";
    const mode = fogLens === "hero" ? "individual" : fogLens === "gm-free" ? "off" : "party";
    const visionState = createInitialSessionVisionState({
      enabled,
      mode,
      ambientLight,
      lightSources,
    });
    visionState.exploredByKey = exploredByKey;

    const toObserver = (
      hero: TableSceneState["party"][number],
      allowOverride: boolean,
    ): VisionObserver => {
      const placement = scene.placements[hero.id];
      const effectiveRaceId =
        allowOverride && senseOverride !== "sheet" ? senseOverride : hero.raceId;
      return {
        id: hero.id,
        name: hero.name,
        position: placement?.position ?? { x: 7, y: 3 },
        size: getRace(effectiveRaceId).size,
        profile: resolveVisionProfile({
          raceId: effectiveRaceId,
          stance: placement?.stance ?? "awake",
        }),
      };
    };

    const selectedHero = scene.party.find((h) => h.id === effectiveSelectedHeroId) ?? scene.party[0];
    const observers: VisionObserver[] =
      fogLens === "hero"
        ? selectedHero
          ? [toObserver(selectedHero, true)]
          : []
        : scene.party.map((hero) => toObserver(hero, hero.id === effectiveSelectedHeroId));

    return buildViewerVisionProjection({
      map: scene.map,
      vision: visionState,
      observers,
      actorPositions,
      exploredKey: activeExploredKey,
      heroSummary:
        fogLens === "hero" && selectedHero
          ? { heroId: selectedHero.id, heroName: selectedHero.name }
          : { heroId: null, heroName: null },
      gmTranslucentOverlay: fogLens === "gm-contour",
    });
  }, [
    scene.map,
    scene.party,
    scene.placements,
    effectiveSelectedHeroId,
    fogLens,
    senseOverride,
    ambientLight,
    campfireLit,
    heroTorchActive,
    exploredByKey,
    activeExploredKey,
  ]);

  function commitVisionMemory() {
    if (!visionProjection.enabled) return;
    const cellCount = scene.map.width * scene.map.height;
    setExploredByKey((current) => {
      const prev = decodeExploredBitset(current[activeExploredKey], cellCount);
      const next = accumulateExplored(prev, Uint8Array.from(visionProjection.cells));
      const encoded = encodeExploredBitset(next);
      if (encoded === current[activeExploredKey]) return current;
      return { ...current, [activeExploredKey]: encoded };
    });
  }

  const highlights: HighlightSquare[] = useMemo(() => {
    const cells: HighlightSquare[] = [];
    if (gmOpen && (pickingOrigin || originPreset === "custom")) {
      cells.push({ x: activeOrigin.x, y: activeOrigin.y, tone: "ranged" });
    }
    if (!effectiveSelectedHeroId || pickingOrigin) return cells;
    const placement = scene.placements[effectiveSelectedHeroId];
    if (!placement) return cells;
    for (let dy = -2; dy <= 2; dy += 1) {
      for (let dx = -2; dx <= 2; dx += 1) {
        if (dx === 0 && dy === 0) continue;
        const pos = { x: placement.position.x + dx, y: placement.position.y + dy };
        if (isCellWalkableInScene(scene, pos, effectiveSelectedHeroId)) {
          cells.push({ x: pos.x, y: pos.y, tone: "move" });
        }
      }
    }
    return cells;
  }, [scene, effectiveSelectedHeroId, gmOpen, pickingOrigin, originPreset, activeOrigin]);

  const activeCue = scene.activeCue;
  const activeCueStillOpen = Boolean(activeCue && nowTick <= activeCue.expiresAt);
  const latestCheck = useMemo(() => {
    const last = scene.checks[scene.checks.length - 1] ?? null;
    if (!last) return null;
    if (rollingCheck && rollingCheck.id === last.id) return null;
    return last;
  }, [scene.checks, rollingCheck]);

  const pendingQuizChoices = useMemo(() => {
    if (!pendingCheckModal) return [];
    const rec = scene.cueHistory.find(
      (item) => item.cueOccurrenceId === pendingCheckModal.cueOccurrenceId,
    );
    if (!rec) return [];
    return buildPerceptionQuizChoices(rec, scene.seed);
  }, [pendingCheckModal, scene.cueHistory, scene.seed]);

  function clearDiceTimers() {
    for (const id of diceTimersRef.current) {
      window.clearTimeout(id);
    }
    diceTimersRef.current = [];
  }

  function finishDiceReveal(checkId: string) {
    clearDiceTimers();
    setRollingCheck((current) => (current?.id === checkId ? null : current));
    const fadeTimer = window.setTimeout(() => {
      setTableDice((current) =>
        current && current.key === checkId ? { ...current, fading: true } : current,
      );
      const clearTimer = window.setTimeout(() => {
        setTableDice((current) => (current && current.key === checkId ? undefined : current));
      }, 340);
      diceTimersRef.current.push(clearTimer);
    }, 1700);
    diceTimersRef.current.push(fadeTimer);
  }

  function handleDiceSettled() {
    if (!rollingCheck) return;
    finishDiceReveal(rollingCheck.id);
  }

  function loadUserRosterIntoCamp() {
    if (savedRoster.length === 0) return;
    setAppliedSavedRoster(true);
    setScene(createCampSceneState(savedRoster.slice(0, 6), Date.now() % 100000));
    setExploredByKey({});
    setPendingCheckModal(null);
    setNoticeMessage(null);
    setLiveCue(null);
  }

  function handleMoveHero(heroId: string, pos: Position): boolean {
    unlockSceneAudio();
    const next = moveSceneHero(scene, heroId, pos);
    if (next === scene) return false;
    commitVisionMemory();
    setScene(next);
    return true;
  }

  function handleSquareClick(pos: Position) {
    if (pickingOrigin) {
      setCustomOrigin(pos);
      setOriginPreset("custom");
      setPickingOrigin(false);
      return;
    }
    if (!effectiveSelectedHeroId) return;
    handleMoveHero(effectiveSelectedHeroId, pos);
  }

  function handleStanceChange(heroId: string, stance: HeroSceneStance) {
    unlockSceneAudio();
    commitVisionMemory();
    setScene((current) => setHeroStance(current, heroId, stance));
  }

  function handleToggleAmbientLoop(soundId: string) {
    unlockSceneAudio();
    const next = new Set(activeLoops);
    if (next.has(soundId)) {
      stopAmbientLoop(soundId);
      next.delete(soundId);
    } else if (startAmbientLoop(soundId, ambientVolume)) {
      next.add(soundId);
    }
    setActiveLoops(next);
  }

  function handleAmbientVolumeChange(vol: number) {
    setAmbientVolume(vol);
    for (const id of activeLoops) {
      setAmbientLoopVolume(id, vol);
    }
  }

  function handleStopAllLoops() {
    stopAllAmbientLoops();
    setActiveLoops(new Set());
  }

  function buildAudience(): CueAudience {
    if (audienceChoice === "watch_only") return { kind: "watch_only" };
    if (audienceChoice === "awake_only") return { kind: "awake_only" };
    return { kind: "all" };
  }

  function executeCueSpec(
    cueIdOrSpec: string | SceneCueSpec,
    opacityOverride?: number,
    originOverride?: Position,
  ) {
    unlockSceneAudio();
    const now = Date.now();
    setNowTick(now);
    const audience = buildAudience();
    setScene((current) => {
      const { state: next, record } = fireSceneCue(current, cueIdOrSpec, now, {
        audience,
        opacityOverride,
        originOverride,
      });
      if (!record) return current;

      const projected = projectCueForViewer(
        record,
        current.party.map((h) => h.id),
        { includeAmbientCaptions: ambientCaptions },
      );

      if (projected) {
        if (projected.soundId) {
          playSceneCueSound(projected.soundId, {
            pan: panForBoardOrigin(projected.origin, current.map.width),
            volume: 0.65,
            eventId: projected.cueOccurrenceId,
          });
        }
        if (projected.visual) {
          setLiveCue(projected);
        }
        if (projected.accessibleAmbientText) {
          setAmbientTicker(projected.accessibleAmbientText);
        }
      }
      return next;
    });
    setNoticeMessage(null);
    setDelayedCueLabel(null);
  }

  function scheduleOrRun(label: string, delayMs: number, run: () => void) {
    unlockSceneAudio();
    if (delayTimerRef.current !== null) {
      window.clearTimeout(delayTimerRef.current);
      delayTimerRef.current = null;
    }
    if (delayMs > 0) {
      setDelayedCueLabel(`${label} em ${Math.round(delayMs / 1000)}s…`);
      setGmOpen(false);
      delayTimerRef.current = window.setTimeout(() => {
        delayTimerRef.current = null;
        run();
      }, delayMs);
      return;
    }
    run();
  }

  function handleFireVisualCue(cueId: string, delayMs = 0) {
    const cue = CAMP_SCENE_CUES.find((c) => c.id === cueId);
    scheduleOrRun(cue?.labelInternal ?? cueId, delayMs, () => {
      executeCueSpec(
        cueId,
        cueId === "camp-shadow-pass" ? shadowOpacity : undefined,
      );
    });
  }

  function handleFireCatalogSound(entry: SoundCatalogEntry, delayMs = 0) {
    const origin = { ...activeOrigin };
    const mode = soundFireMode;
    scheduleOrRun(entry.name, delayMs, () => {
      if (mode === "atmosphere") {
        // Pure atmosphere/impact one-shot: plays spatially without opening a perception window
        playSceneCueSound(entry.id, {
          pan: panForBoardOrigin(origin, scene.map.width),
          volume: 0.68,
        });
        if (ambientCaptions) {
          setAmbientTicker(entry.accessibleAmbientText);
        }
        setDelayedCueLabel(null);
        return;
      }

      const spec = buildSoundCueSpec(entry.id, {
        origin,
        audience: buildAudience(),
      });
      if (!spec) return;
      executeCueSpec(spec);
    });
  }

  function handlePerceivedClick() {
    unlockSceneAudio();
    const now = Date.now();
    const preferredHeroId = effectiveSelectedHeroId ?? undefined;
    const result = declarePerceived(
      scene,
      { heroId: preferredHeroId, source: "hud_button" },
      now,
    );
    if (!result.matched || !result.declaration || !scene.activeCue) {
      if (now - lastEmptyClickRef.current < 1400) return;
      lastEmptyClickRef.current = now;
      setNoticeMessage(NEUTRAL_NO_PERCEPTION_MESSAGE);
      return;
    }

    setScene(result.state);
    setNoticeMessage(null);
    const defaultSkill = scene.activeCue.spec.eligibleSkills[0] ?? "listen";
    setPendingCheckModal({
      cueOccurrenceId: result.declaration.cueOccurrenceId,
      heroId: result.declaration.heroId,
      skillId: defaultSkill,
      step: "confirm",
    });
  }

  function handleGmVoiceRequestCheck(heroId: string, skillId: "listen" | "spot") {
    unlockSceneAudio();
    const now = Date.now();
    const result = declarePerceived(scene, { heroId, source: "gm_voice" }, now);
    if (!result.matched || !result.declaration) {
      setNoticeMessage("Dispare um estímulo antes de pedir um teste vinculado a ele.");
      return;
    }
    setScene(result.state);
    setPendingCheckModal({
      cueOccurrenceId: result.declaration.cueOccurrenceId,
      heroId,
      skillId,
      step: "roll",
    });
  }

  function handleConfirmStimulus(isCorrect: boolean) {
    if (!pendingCheckModal) return;
    if (!isCorrect) {
      setPendingCheckModal(null);
      setNoticeMessage("Não era bem isso que chamou atenção. A noite continua silenciosa.");
      return;
    }
    setPendingCheckModal({
      ...pendingCheckModal,
      step: "roll",
    });
  }

  function handleRollPerception() {
    if (!pendingCheckModal) return;
    const { state: next, check, error } = resolveScenePerceptionCheck(
      scene,
      {
        heroId: pendingCheckModal.heroId,
        skillId: pendingCheckModal.skillId,
        cueOccurrenceId: pendingCheckModal.cueOccurrenceId,
      },
      Date.now(),
    );
    if (error || !check) {
      setNoticeMessage(error ?? "Não foi possível realizar o teste.");
      return;
    }
    setScene(next);
    setPendingCheckModal(null);
    setNoticeMessage(null);

    clearDiceTimers();
    setRollingCheck(check);
    setTableDice({
      key: check.id,
      throws: [{ sides: 20, value: check.d20, kind: "attack" }],
      fading: false,
      customization: myDiceStyle,
    });
    if (!muted && typeof Audio !== "undefined") {
      try {
        const rollAudio = new Audio("/dice-roll.mp3");
        diceAudio.current = rollAudio;
        rollAudio.volume = 0.6;
        void rollAudio.play().catch(() => {});
      } catch {
        // Ignore media errors in headless/test environments
      }
    }
    const safetyTimer = window.setTimeout(() => {
      finishDiceReveal(check.id);
    }, 2600);
    diceTimersRef.current.push(safetyTimer);
  }

  function handleAlertParty() {
    unlockSceneAudio();
    setScene((current) => alertCampParty(current));
    setNoticeMessage("Alerta dado! Os heróis acordam e se levantam junto à fogueira.");
  }

  function handleStartAmbush() {
    unlockSceneAudio();
    const started = transitionSceneToCombat(scene, {
      seed: Date.now() % 100000,
      interactiveRolls: {
        enabled: true,
        defaultTimeoutMs: 10_000,
        nowMs: Date.now(),
      },
    });
    setCombat(started);
    setCombatError(null);
    setPresenting(false);
  }

  function handleCombatAction(action: CombatAction) {
    if (!combat) return;
    const reacting =
      action.type === "aoo" ||
      action.type === "decline-aoo" ||
      action.type === "resolve-roll" ||
      action.type === "resolve-rolls-batch";
    if (combatBusy && !reacting) return;
    try {
      setCombat(
        applyPlayerAction(combat, action, {
          autoMonsters: false,
          rollResolutionSource: "manual",
          nowMs: Date.now(),
        }),
      );
      setCombatError(null);
    } catch (err) {
      setCombatError(err instanceof Error ? err.message : "Ação ilegal");
    }
  }

  function handleExpireCombatRolls() {
    setCombat((current) => {
      if (!current) return current;
      const exp = expirePendingRolls(current, Date.now(), { aooMode: "prompt" });
      return exp.changed ? exp.combat : current;
    });
  }

  if (combat) {
    const sleepersCaught = scene.party.filter(
      (h) => scene.placements[h.id]?.stance === "sleeping",
    ).length;

    return (
      <div className="relative">
        {combatError && (
          <div className="fixed left-1/2 top-20 z-50 -translate-x-1/2 rounded-full bg-[#5c2017] px-4 py-2 text-xs text-[#f9d5c8] shadow-lg">
            {combatError}
          </div>
        )}
        <ArenaClient
          sheetContext="story-combat"
          title="Emboscada no Acampamento"
          combat={combat}
          builds={scene.party}
          stage={1}
          canControl={(actorId) => scene.party.some((h) => h.id === actorId)}
          busy={combatBusy}
          onAction={handleCombatAction}
          onExpirePendingRolls={handleExpireCombatRolls}
          onReturn={() => setCombat(null)}
          onRematch={handleStartAmbush}
          onPresentingChange={setPresenting}
          accessibleTargets
          scenePreset="camp-night"
          shell={{
            exitLabel: "Voltar ao acampamento",
            onExit: () => setCombat(null),
            stageLabel: "Acampamento na Clareira · Emboscada",
            badge: sleepersCaught > 0 ? `${sleepersCaught} pegos dormindo (Caído)` : "Grupo alertado",
          }}
          topBanner={
            <div className="rounded-full border border-[#d4a054]/35 bg-[#120d0a]/90 px-4 py-1.5 text-xs text-[#f3e6d0] shadow-lg backdrop-blur-sm">
              {sleepersCaught > 0
                ? `Emboscada iniciada na formação real · ${sleepersCaught} herói(s) começaram Caídos perto da fogueira.`
                : "Grupo alertado a tempo! Todos entraram de pé na formação escolhida."}
            </div>
          }
        />
      </div>
    );
  }

  const watchHeroes = scene.party.filter((h) => scene.placements[h.id]?.stance === "watch");
  const sleepingCount = scene.party.filter((h) => scene.placements[h.id]?.stance === "sleeping").length;
  const activeDeclarations = activeCue
    ? scene.declarations.filter((d) => d.cueOccurrenceId === activeCue.cueOccurrenceId)
    : [];

  return (
    <main className="relative grid grid-cols-1 grid-rows-[auto_minmax(0,1fr)_auto] h-[calc(100dvh-65px)] min-h-[36rem] w-full overflow-hidden bg-[#0c0f14]">
      {/* Fullscreen 3D Campfire Tabletop */}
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
          selectedId={effectiveSelectedHeroId ?? undefined}
          highlights={highlights}
          canDragCurrent={!pickingOrigin}
          fx={[]}
          onSquare={handleSquareClick}
          onToken={(id) => {
            unlockSceneAudio();
            if (!pickingOrigin) setSelectedHeroId(id);
          }}
          onDrop={(pos) =>
            !pickingOrigin && effectiveSelectedHeroId
              ? handleMoveHero(effectiveSelectedHeroId, pos)
              : false
          }
          onDropToken={(id, pos) => {
            if (pickingOrigin) return false;
            setSelectedHeroId(id);
            return handleMoveHero(id, pos);
          }}
          onDiceSettled={handleDiceSettled}
        />
      </div>

      {/* Top Overlay Bar */}
      <div className="pointer-events-none relative row-start-1 z-20 flex flex-wrap items-start justify-between gap-2 p-3 sm:p-4">
        <div className="pointer-events-auto flex flex-wrap items-center gap-2 rounded-2xl border border-[#3a2a1c] bg-[#140f0c]/88 px-3.5 py-2 backdrop-blur-md">
          <Link href={returnHref} className="text-xs text-[#b9a48a] hover:text-[#f3e6d0]">
            ← Campanha
          </Link>
          <span className="text-[#3a2a1c]">|</span>
          <div>
            <p className="text-xs font-semibold text-[#f3e6d0]">
              Acampamento na Clareira · Mesa 3D
            </p>
            <p className="text-[11px] text-[#b9a48a]">
              {pickingOrigin
                ? "Clique em qualquer célula do tabuleiro para definir a origem do som…"
                : `Arraste os tokens ou clique no chão para montar a formação · ${
                    watchHeroes.length > 0
                      ? `Vigia: ${watchHeroes.map((h) => h.name).join(", ")}`
                      : "Ninguém de guarda!"
                  }`}
            </p>
          </div>
          <span
            data-testid="vision-summary-pill"
            className="rounded-full border border-[#5d7ba3]/50 bg-[#141d29] px-2.5 py-0.5 text-[11px] font-medium text-[#b8d2f4]"
          >
            {fogLens === "gm-free"
              ? "Visão Livre (GM)"
              : fogLens === "gm-contour"
                ? "Contorno do Fog (GM)"
                : `${visionProjection.observerSummary.heroName ? `${visionProjection.observerSummary.heroName} · ` : ""}${visionProjection.observerSummary.badges.join(" · ")}`}
          </span>
        </div>

        <div className="pointer-events-auto flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="rounded-full border border-[#57402a] bg-[#140f0c]/90 px-3 py-1.5 text-xs text-[#e6d7be]"
            aria-pressed={muted}
            onClick={() => {
              setSceneMuted(!muted);
              setMuted(!muted);
              if (!muted) {
                setActiveLoops(new Set());
                diceAudio.current?.pause();
              } else unlockSceneAudio();
            }}
          >
            {muted ? "Ativar som" : "Silenciar mesa"}
          </button>
          {canUseSavedRoster && (
            <button
              type="button"
              onClick={loadUserRosterIntoCamp}
              className="rounded-full border border-[#d4a054]/45 bg-[#221812]/90 px-3 py-1.5 text-xs text-[#d4a054] backdrop-blur-md hover:border-[#d4a054]"
            >
              Usar meus personagens ({savedRoster.length})
            </button>
          )}
          <button
            type="button"
            onClick={() => boardRef.current?.resetCamera()}
            className="rounded-full border border-[#3a2a1c] bg-[#140f0c]/88 px-3 py-1.5 text-xs text-[#e6d7be] backdrop-blur-md hover:border-[#d4a054]/60"
          >
            Centralizar câmera
          </button>
          <button
            type="button"
            onClick={() => setGmOpen((open) => !open)}
            className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold backdrop-blur-md transition ${
              gmOpen
                ? "border-[#c45c26] bg-[#c45c26] text-white"
                : "border-[#d4a054]/45 bg-[#140f0c]/88 text-[#f0c36a] hover:border-[#d4a054]"
            }`}
          >
            {gmOpen ? "Ocultar Painel do Mestre" : "Abrir Painel do Mestre"}
          </button>
        </div>
      </div>

      {/* Subtle delayed countdown indicator */}
      {delayedCueLabel && (
        <div className="pointer-events-none absolute left-1/2 top-20 z-20 -translate-x-1/2 rounded-full border border-[#57402a] bg-[#140f0c]/85 px-3.5 py-1 text-[11px] text-[#b9a48a] backdrop-blur-sm">
          Olhe para o mapa e escute… ({delayedCueLabel})
        </div>
      )}

      {/* Opt-in Ambient Captions Ticker */}
      {ambientCaptions && ambientTicker && (
        <div
          aria-live="polite"
          className="pointer-events-none absolute bottom-40 left-1/2 z-40 w-max max-w-[90vw] -translate-x-1/2 rounded-full border border-[#3a2a1c] bg-[#140f0c]/80 px-4 py-1.5 text-xs text-[#c9b79f] backdrop-blur-sm"
        >
          {ambientTicker}
        </div>
      )}

      {/* GM Live Sensory Direction & Soundboard Panel */}
      {gmOpen && (
        <aside
          aria-label="Painel do Mestre"
          className="relative row-start-2 justify-self-end self-start mr-3 z-30 max-h-full min-h-0 w-[22.5rem] max-w-[calc(100vw-24px)] space-y-3 overflow-y-auto rounded-2xl border border-[#c45c26]/50 bg-[#140f0c]/92 p-3.5 text-xs text-[#e6d7be] shadow-2xl backdrop-blur-md sm:mr-4 sm:w-96"
        >
          <div className="flex items-center justify-between gap-2 border-b border-[#3a2a1c] pb-2">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#f09b6c]">
                Direção do Mestre
              </p>
              <p className="text-sm font-semibold text-[#f3e6d0]">
                Soundboard & Estímulos 3D
              </p>
            </div>
            <span className="rounded-full bg-[#2a1b13] px-2 py-0.5 text-[10px] text-[#d4a054]">
              GM
            </span>
          </div>

          {/* Cloud of War & Dynamic 3.5 Vision Controls */}
          <div className="space-y-2 rounded-xl border border-[#4a668a]/50 bg-[#111722] p-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="font-semibold text-[#d7e6fa]">Cloud of War · Visão 3.5</p>
              <span className="rounded-full bg-[#1c283a] px-2 py-0.5 text-[10px] text-[#9fc1eb]">
                {ambientLight === "darkness"
                  ? "Breu"
                  : ambientLight === "dim"
                    ? "Luar"
                    : "Dia"}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  ["hero", "Olhos do herói"],
                  ["party", "Grupo todo"],
                  ["gm-contour", "Contorno GM"],
                  ["gm-free", "Mestre livre"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setFogLens(id)}
                  className={`rounded-lg border px-2 py-1.5 text-[11px] font-medium transition ${
                    fogLens === id
                      ? "border-[#7aa6df] bg-[#1e2d44] text-[#eef5ff]"
                      : "border-[#2a374a] bg-[#141b26] text-[#9eb2cc] hover:border-[#7aa6df]/60"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {fogLens === "hero" && (
              <div className="space-y-1">
                <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-[#8ea8c9]">
                  Comparar sentidos no herói selecionado
                </p>
                <div className="grid grid-cols-4 gap-1">
                  {(
                    [
                      ["sheet", "Ficha"],
                      ["human", "Humano"],
                      ["elf", "Elfo ×2"],
                      ["dwarf", "Anão 18m"],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setSenseOverride(id)}
                      className={`rounded-md border px-1.5 py-1 text-[10px] font-medium transition ${
                        senseOverride === id
                          ? "border-[#d4a054] bg-[#2a1f14] text-[#f6d38f]"
                          : "border-[#2a374a] bg-[#141b26] text-[#9eb2cc] hover:border-[#7aa6df]/60"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  ["darkness", "Breu"],
                  ["dim", "Luar"],
                  ["bright", "Dia"],
                ] as const
              ).map(([level, label]) => (
                <button
                  key={level}
                  type="button"
                  onClick={() => setAmbientLight(level)}
                  className={`rounded-md border px-2 py-1 text-[10px] font-medium transition ${
                    ambientLight === level
                      ? "border-[#7aa6df] bg-[#1e2d44] text-[#eef5ff]"
                      : "border-[#2a374a] bg-[#141b26] text-[#9eb2cc] hover:border-[#7aa6df]/60"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                aria-pressed={campfireLit}
                onClick={() => setCampfireLit((v) => !v)}
                className={`flex-1 rounded-lg border px-2 py-1.5 text-[11px] font-medium transition ${
                  campfireLit
                    ? "border-[#d97736] bg-[#361d10] text-[#ffd4ad]"
                    : "border-[#2a374a] bg-[#141b26] text-[#8ea0b8]"
                }`}
              >
                {campfireLit ? "Fogueira: Acesa" : "Fogueira: Apagada"}
              </button>
              <button
                type="button"
                aria-pressed={heroTorchActive}
                onClick={() => setHeroTorchActive((v) => !v)}
                className={`flex-1 rounded-lg border px-2 py-1.5 text-[11px] font-medium transition ${
                  heroTorchActive
                    ? "border-[#d4a054] bg-[#302312] text-[#fae0a7]"
                    : "border-[#2a374a] bg-[#141b26] text-[#8ea0b8]"
                }`}
              >
                {heroTorchActive ? "Tocha no herói: On" : "Tocha no herói: Off"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setFogLens("hero");
                  setSenseOverride("human");
                  setAmbientLight("darkness");
                  setCampfireLit(false);
                  setHeroTorchActive(false);
                  setExploredByKey({});
                }}
                className="w-full rounded-lg border border-red-500/40 bg-red-950/35 px-2 py-1.5 text-[11px] font-medium text-red-200 hover:border-red-400"
              >
                🌑 Testar breu total (Humano sem fogo)
              </button>
              <button
                type="button"
                onClick={() => setExploredByKey({})}
                className="rounded-lg border border-[#2a374a] bg-[#141b26] px-2 py-1.5 text-[10px] text-[#9eb2cc] hover:border-[#7aa6df]/60"
                title="Resetar células memorizadas"
              >
                Limpar memória
              </button>
            </div>
          </div>

          {/* Audience Filter */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-medium text-[#d4a054]">Quem recebe estímulos de percepção</p>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  ["watch_only", "Só vigia"],
                  ["awake_only", "Acordados"],
                  ["all", "Todos"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setAudienceChoice(id)}
                  className={`rounded-lg border px-2 py-1.5 text-[11px] font-medium transition ${
                    audienceChoice === id
                      ? "border-[#d4a054] bg-[#2a1d14] text-[#f3e6d0]"
                      : "border-[#3a2a1c] bg-[#1a120e] text-[#b9a48a] hover:border-[#d4a054]/50"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Visual 3D Cues (Low-Opacity Shadow & Bush Rustle) */}
          <div className="space-y-2 rounded-xl border border-[#3a2a1c] bg-[#1a120e] p-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="font-semibold text-[#f3e6d0]">Vulto de baixa opacidade (3D)</p>
              <span className="text-[10px] text-[#d4a054]">
                {Math.round(shadowOpacity * 100)}% opacidade
              </span>
            </div>
            <input
              type="range"
              min={10}
              max={28}
              step={2}
              value={Math.round(shadowOpacity * 100)}
              onChange={(e) => setShadowOpacity(Number(e.target.value) / 100)}
              aria-label="Opacidade do vulto"
              className="w-full accent-[#c45c26]"
            />
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => handleFireVisualCue("camp-shadow-pass", 0)}
                className="flex-1 rounded-lg bg-[#c45c26] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#d46b2c]"
              >
                Passar vulto
              </button>
              <button
                type="button"
                onClick={() => handleFireVisualCue("camp-shadow-pass", 3000)}
                className="rounded-lg border border-[#57402a] bg-[#221812] px-2 py-1.5 text-[11px] text-[#d4a054] hover:border-[#d4a054]"
                title="Esconde o painel e faz o vulto cruzar em 3s"
              >
                3s
              </button>
              <button
                type="button"
                onClick={() => handleFireVisualCue("camp-bush-rustle", 0)}
                className="rounded-lg border border-[#57402a] bg-[#221812] px-2 py-1.5 text-[11px] text-[#e6d7be] hover:border-[#d4a054]"
                title="Mexer arbusto na borda leste + som de folhas"
              >
                Arbusto
              </button>
            </div>
          </div>

          {/* Complete 48-Sound RPG Soundboard */}
          <SoundboardPanel
            muted={muted}
            effectVolume={effectVolume}
            onEffectVolumeChange={(value) => {
              setEffects(value);
              setEffectVolume(value);
            }}
            activeLoops={activeLoops}
            ambientVolume={ambientVolume}
            onToggleLoop={handleToggleAmbientLoop}
            onAmbientVolumeChange={handleAmbientVolumeChange}
            onStopAllLoops={handleStopAllLoops}
            fireMode={soundFireMode}
            onFireModeChange={setSoundFireMode}
            originPreset={originPreset}
            customOrigin={customOrigin}
            pickingOrigin={pickingOrigin}
            onSelectOriginPreset={(preset) => {
              setPickingOrigin(false);
              setOriginPreset(preset);
            }}
            onTogglePickOrigin={() => setPickingOrigin((v) => !v)}
            onFireSound={handleFireCatalogSound}
          />

          {/* Live GM Cue Telemetry & Voice Override */}
          <div className="space-y-2 rounded-xl border border-[#3a2a1c] bg-[#0f0b09] p-2.5">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#b9a48a]">
              Status do estímulo (só GM vê)
            </p>
            {activeCue ? (
              <>
                <p className="text-xs font-medium text-[#f3e6d0]">
                  {activeCue.spec.labelInternal}
                </p>
                <p className="text-[11px] text-[#b9a48a]">
                  {activeCueStillOpen
                    ? `Janela aberta (${Math.max(0, Math.ceil((activeCue.expiresAt - nowTick) / 1000))}s restantes)`
                    : "Janela encerrada sem novos testes."}
                  {" · "}
                  Elegíveis:{" "}
                  {activeCue.eligibleHeroIds.length > 0
                    ? activeCue.eligibleHeroIds
                        .map((id) => scene.party.find((h) => h.id === id)?.name ?? id)
                        .join(", ")
                    : "nenhum (todos dormindo!)"}
                </p>
                {activeDeclarations.length === 0 ? (
                  <p className="text-[11px] italic text-[#9e8a74]">
                    Nenhum jogador reagiu ainda — se ficarem quietos, nenhum teste é rolado.
                  </p>
                ) : (
                  <ul className="space-y-1 text-[11px] text-[#9de6b1]">
                    {activeDeclarations.map((decl) => {
                      const hero = scene.party.find((h) => h.id === decl.heroId);
                      return (
                        <li key={decl.id}>
                          ✓ {hero?.name ?? decl.heroId} declarou ({(decl.elapsedMs / 1000).toFixed(1)}s)
                        </li>
                      );
                    })}
                  </ul>
                )}
                {activeCueStillOpen && effectiveSelectedHeroId && (
                  <button
                    type="button"
                    onClick={() =>
                      handleGmVoiceRequestCheck(
                        effectiveSelectedHeroId,
                        activeCue.spec.kind === "silhouette_pass" ? "spot" : "listen",
                      )
                    }
                    className="w-full rounded-lg border border-[#d4a054]/50 bg-[#241911] px-2.5 py-1.5 text-[11px] font-medium text-[#f0c36a] hover:border-[#d4a054]"
                  >
                    Jogador falou na voz → Pedir{" "}
                    {activeCue.spec.kind === "silhouette_pass" ? "Observar" : "Ouvir"} (
                    {scene.party.find((h) => h.id === effectiveSelectedHeroId)?.name})
                  </button>
                )}
              </>
            ) : (
              <p className="text-[11px] text-[#8f7b65]">
                Nenhum estímulo ativo. O acampamento está em silêncio.
              </p>
            )}
          </div>

          {/* Seamless Transition to Combat */}
          <div className="border-t border-[#3a2a1c] pt-2.5">
            <button
              type="button"
              onClick={handleStartAmbush}
              className="w-full rounded-xl bg-[#7f2b1c] px-3 py-2 text-xs font-semibold text-[#ffe8e0] hover:bg-[#9b3523]"
            >
              Iniciar emboscada neste mapa
            </button>
            <p className="mt-1 text-[10px] leading-4 text-[#8f7b65]">
              Mantém a formação exata na mesa ({sleepingCount} dormindo entram Caídos).
            </p>
          </div>
        </aside>
      )}

      {/* Perception Confirmation / Roll Card (Floating on Table HUD) */}
      {pendingCheckModal && (
        <div
          role="dialog"
          aria-label="Confirmação e teste de percepção"
          className="absolute bottom-36 left-4 z-50 w-96 max-w-[calc(100vw-32px)] space-y-3 rounded-2xl border border-[#d4a054]/60 bg-[#140f0c]/95 p-4 text-xs text-[#e6d7be] shadow-2xl backdrop-blur-md"
        >
          {pendingCheckModal.step === "confirm" ? (
            <>
              <p className="text-sm font-semibold text-[#f3e6d0]">O que você percebeu na cena?</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {pendingQuizChoices.map((choice) => (
                  <button
                    key={choice.id}
                    type="button"
                    onClick={() => handleConfirmStimulus(choice.isCorrect)}
                    className="rounded-xl border border-[#57402a] bg-[#1e1510] px-3 py-2 text-left text-xs text-[#f3e6d0] hover:border-[#d4a054]"
                  >
                    {choice.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setPendingCheckModal(null)}
                className="text-[11px] text-[#8f7b65] hover:text-[#e6d7be]"
              >
                Cancelar
              </button>
            </>
          ) : (
            (() => {
              const hero = scene.party.find((h) => h.id === pendingCheckModal.heroId);
              const placement = hero ? scene.placements[hero.id] : undefined;
              const summary = hero ? summarizeBuild(hero) : null;
              const listenBonus = summary?.skills.find((s) => s.id === "listen")?.total ?? 0;
              const spotBonus = summary?.skills.find((s) => s.id === "spot")?.total ?? 0;
              const isSleeping = placement?.stance === "sleeping";
              return (
                <>
                  <p className="text-sm font-semibold text-[#f3e6d0]">
                    Teste na mesa · {hero?.name}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {scene.party.map((member) => {
                      const st = scene.placements[member.id]?.stance;
                      const chosen = member.id === pendingCheckModal.heroId;
                      return (
                        <button
                          key={member.id}
                          type="button"
                          onClick={() =>
                            setPendingCheckModal({ ...pendingCheckModal, heroId: member.id })
                          }
                          className={`rounded-full border px-2.5 py-1 text-[11px] ${
                            chosen
                              ? "border-[#d4a054] bg-[#2a1d14] text-[#f3e6d0]"
                              : "border-[#3a2a1c] bg-[#1a120e] text-[#b9a48a]"
                          }`}
                        >
                          {member.name} ({st ? STANCE_LABEL[st] : ""})
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setPendingCheckModal({ ...pendingCheckModal, skillId: "listen" })
                      }
                      className={`flex-1 rounded-xl border px-3 py-2 text-left ${
                        pendingCheckModal.skillId === "listen"
                          ? "border-[#c45c26] bg-[#261710] text-[#f3e6d0]"
                          : "border-[#3a2a1c] bg-[#1a120e] text-[#b9a48a]"
                      }`}
                    >
                      <span className="block font-semibold">Ouvir</span>
                      <span className="text-[11px] text-[#d4a054]">
                        {formatSigned(listenBonus)}
                        {isSleeping ? " (−10 dormindo)" : ""}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={isSleeping}
                      onClick={() =>
                        setPendingCheckModal({ ...pendingCheckModal, skillId: "spot" })
                      }
                      className={`flex-1 rounded-xl border px-3 py-2 text-left ${
                        isSleeping
                          ? "cursor-not-allowed border-[#2a221c] bg-[#140f0c] text-[#6d5d4e]"
                          : pendingCheckModal.skillId === "spot"
                            ? "border-[#c45c26] bg-[#261710] text-[#f3e6d0]"
                            : "border-[#3a2a1c] bg-[#1a120e] text-[#b9a48a]"
                      }`}
                    >
                      <span className="block font-semibold">Observar</span>
                      <span className="text-[11px] text-[#d4a054]">
                        {isSleeping ? "Dormindo" : formatSigned(spotBonus)}
                      </span>
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleRollPerception}
                      className="rounded-full bg-[#c45c26] px-4 py-2 text-xs font-semibold text-white hover:bg-[#d46b2c]"
                    >
                      Rolar d20
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingCheckModal(null)}
                      className="rounded-full border border-[#3a2a1c] px-3 py-2 text-xs text-[#b9a48a]"
                    >
                      Fechar
                    </button>
                  </div>
                </>
              );
            })()
          )}
        </div>
      )}

      {/* Rolling 3D d20 Pill */}
      {!pendingCheckModal && rollingCheck && (
        <div
          aria-live="polite"
          className="pointer-events-none absolute bottom-36 left-4 z-20 rounded-full border border-[#d4a054]/60 bg-[#140f0c]/92 px-4 py-2 text-xs font-medium text-[#f0c36a] shadow-xl backdrop-blur-md"
        >
          Rolando d20 · {rollingCheck.heroName} ({rollingCheck.skillName})…
        </div>
      )}

      {/* Latest Check Outcome Toast */}
      {!pendingCheckModal && !rollingCheck && (latestCheck || noticeMessage) && (
        <div
          aria-live="polite"
          className="absolute bottom-36 left-4 z-20 max-w-md space-y-2 rounded-2xl border border-[#3a2a1c] bg-[#140f0c]/92 p-3.5 text-xs text-[#e6d7be] shadow-xl backdrop-blur-md"
        >
          {noticeMessage ? (
            <div className="flex items-center justify-between gap-3">
              <p>{noticeMessage}</p>
              <button
                type="button"
                onClick={() => setNoticeMessage(null)}
                className="text-[11px] text-[#8f7b65] hover:text-[#f3e6d0]"
              >
                ✕
              </button>
            </div>
          ) : (
            latestCheck && (
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={`font-semibold ${
                      latestCheck.success ? "text-[#9de6b1]" : "text-[#f0c36a]"
                    }`}
                  >
                    {latestCheck.success ? "✓ " : "• "}
                    {latestCheck.heroName} · {latestCheck.skillName}
                  </span>
                  <span className="rounded-full border border-[#d4a054]/40 bg-[#1a120e] px-2 py-0.5 text-[11px] text-[#f3e6d0]">
                    d20 {latestCheck.d20} {formatSigned(latestCheck.sheetBonus)}
                    {latestCheck.stancePenalty !== 0
                      ? ` ${latestCheck.stancePenalty} (sono)`
                      : ""}{" "}
                    = {latestCheck.total} · CD {latestCheck.dc}
                  </span>
                </div>
                <p className="leading-5 text-[#d9cab4]">{latestCheck.narrative}</p>
                {sleepingCount > 0 && (
                  <button
                    type="button"
                    onClick={handleAlertParty}
                    className="mt-1 rounded-full bg-[#245033] px-3.5 py-1.5 text-[11px] font-semibold text-[#dff5e6] hover:bg-[#2d6640]"
                  >
                    Alertar e acordar o grupo ({sleepingCount})
                  </button>
                )}
              </div>
            )
          )}
        </div>
      )}

      {/* Bottom Tabletop HUD */}
      <div className="pointer-events-none relative row-start-3 z-20 p-3 sm:p-4">
        <div className="pointer-events-auto mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#3a2a1c] bg-[#140f0c]/90 p-3 shadow-2xl backdrop-blur-md">
          {/* Hero Formation Strip */}
          <div className="flex max-w-full items-center gap-2 overflow-x-auto lg:flex-wrap">
            {scene.party.map((hero) => {
              const placement = scene.placements[hero.id];
              const isSelected = hero.id === effectiveSelectedHeroId;
              const stance = placement?.stance ?? "awake";
              return (
                <div
                  key={hero.id}
                  className={`flex shrink-0 items-center gap-2 rounded-xl border px-2.5 py-1.5 text-xs transition ${
                    isSelected
                      ? "border-[#d4a054] bg-[#261b12]"
                      : "border-[#3a2a1c] bg-[#1a120e]"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      unlockSceneAudio();
                      setSelectedHeroId(hero.id);
                    }}
                    className="text-left"
                  >
                    <span className="block font-semibold text-[#f3e6d0]">{hero.name}</span>
                    <span className="text-[10px] text-[#b9a48a]">
                      {shortRaceVisionTag(hero.raceId)} · ({placement?.position.x},{placement?.position.y})
                    </span>
                  </button>
                  <div className="flex gap-1">
                    {(["watch", "awake", "seated", "sleeping"] as const).map((nextStance) => (
                      <button
                        key={nextStance}
                        type="button"
                        onClick={() => handleStanceChange(hero.id, nextStance)}
                        className={`rounded-md border px-1.5 py-0.5 text-[10px] transition ${
                          stance === nextStance
                            ? STANCE_BADGE[nextStance]
                            : "border-transparent text-[#7d6c5a] hover:text-[#d4c4b0]"
                        }`}
                      >
                        {STANCE_LABEL[nextStance]}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Neutral "Percebi algo!" & Opt-in Accessibility */}
          <div className="flex flex-wrap items-center gap-2.5">
            {sleepingCount > 0 && (
              <button
                type="button"
                onClick={handleAlertParty}
                className="rounded-full border border-[#4b8a5b]/50 bg-[#172b1e] px-3 py-2 text-xs font-medium text-[#9de6b1] hover:border-[#9de6b1]"
              >
                Acordar grupo
              </button>
            )}

            <button
              type="button"
              onClick={handlePerceivedClick}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-full border border-[#57402a] bg-[#221812] px-4 py-2 text-xs font-semibold text-[#f3e6d0] hover:border-[#d4a054]"
            >
              Percebi algo!
            </button>

            <label
              className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-[#8f7b65]"
              title="Acessibilidade opcional: descreve sons ambientais em legenda discreta"
            >
              <input
                type="checkbox"
                checked={ambientCaptions}
                onChange={(e) => setAmbientCaptions(e.target.checked)}
                className="h-3.5 w-3.5 accent-[#c45c26]"
              />
              <span>Legendas</span>
            </label>
          </div>
        </div>
      </div>
    </main>
  );
}
