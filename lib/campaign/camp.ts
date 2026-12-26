import { getRace } from "@/lib/data/srd/races";
import { combatantFromBuild } from "@/lib/game/build-character";
import { makeCombatant } from "@/lib/rules/combat/factory";
import {
  buildCompanionCombatantsForParty,
  dedupeCombatantsByCompanion,
  type AnimalCompanionRecord,
} from "@/lib/rules/companions";
import { keyOf } from "@/lib/rules/grid";
import { footprintCells } from "@/lib/rules/terrain";
import type {
  ArenaMap,
  CharacterBuild,
  CombatState,
  Combatant,
  Position,
} from "@/lib/rules/types";
import { getActiveStoryCompanionsForParty } from "./companions";
import {
  LIGHT_SOURCE_PRESETS,
  accumulateExplored,
  buildViewerVisionProjection,
  computeLightField,
  computeObserverVision,
  createInitialSessionVisionState,
  decodeExploredBitset,
  encodeExploredBitset,
  getVisionOpaqueWalls,
  mergeVisionGrids,
  resolveVisionProfile,
  type LightSource,
  type SessionVisionState,
  type ViewerVisionProjection,
  type VisionObserver,
} from "@/lib/rules/vision";
import {
  CAMPFIRE_CELL,
  alertCampParty,
  buildPerceptionQuizChoices,
  createCampSceneState,
  fireSceneCue,
  getCampCue,
  moveSceneHero,
  resolveScenePerceptionCheck,
  setHeroStance,
  type EphemeralCueBroadcast,
  type HeroSceneStance,
  type PerceptionQuizChoice,
  type SceneCheckRecord,
  type SceneCueVisualSpec,
  type TableHeroPlacement,
  type TableSceneState,
} from "@/lib/tabletop/scene";
import { adaptiveMonster, DEFAULT_CAMPAIGN_SETTINGS } from "./adaptive";
import {
  deterministicEncounterSeed,
  isSavedAdaptivePlan,
  planCampaignEncounter,
  type CampaignEncounterPlan,
  type PlannedEncounterUnit,
} from "./encounter";
import {
  heroLightSourceId,
  heroOwnedLightItems,
  parseSessionVisionState,
  type HeroLightItemId,
} from "./vision";
import type {
  CampaignCampStage,
  CampaignChapter,
  CampaignSaveV1,
  CampaignSettings,
} from "./types";
import { getCampaignChapter } from "./valdoria";

export type CampaignCampPhase = "setup" | "watch_cue" | "alerted" | "ambush_ready";

export interface CampActiveCueState {
  cueId: string;
  cueOccurrenceId: string;
  firedAt: number;
  soundId?: string;
  visual?: SceneCueVisualSpec;
  origin: Position;
  eligibleHeroIds: string[];
  accessibleAmbientText: string;
  quizChoices: PerceptionQuizChoice[];
  wrongAttempts: number;
}

export interface CampRevealedEnemy {
  id: string;
  name: string;
  templateId: string;
  variantCr?: number;
  miniId?: PlannedEncounterUnit["miniId"];
  position: Position;
  facing: number;
}

export interface CampaignCampState {
  stageId: string;
  encounterId: string;
  phase: CampaignCampPhase;
  seed: number;
  placements: Record<string, TableHeroPlacement>;
  partyAlerted: boolean;
  activeCue: CampActiveCueState | null;
  check: SceneCheckRecord | null;
  /** Always empty before perception succeeds or ambush erupts (zero hidden enemy leak). */
  revealedEnemies: CampRevealedEnemy[];
  plan?: CampaignEncounterPlan;
  vision: SessionVisionState;
  outcomeNotice?: string;
  lastFeedback?: string;
}

const VALID_STANCES: ReadonlySet<HeroSceneStance> = new Set([
  "watch",
  "awake",
  "seated",
  "sleeping",
]);

const VALID_CAMP_PHASES: ReadonlySet<CampaignCampPhase> = new Set([
  "setup",
  "watch_cue",
  "alerted",
  "ambush_ready",
]);

const CAMP_STORY_CUE_IDS = ["camp-twig-snap", "camp-bush-rustle"] as const;

function bump(save: CampaignSaveV1, patch: Partial<CampaignSaveV1>, timestamp?: string): CampaignSaveV1 {
  return {
    ...save,
    ...patch,
    revision: save.revision + 1,
    updatedAt: timestamp ?? new Date().toISOString(),
  };
}

function getActiveCampContext(save: CampaignSaveV1): {
  chapter: CampaignChapter;
  stage: CampaignCampStage;
  camp: CampaignCampState;
} | null {
  if (save.phase !== "chapter_scene") return null;
  const chapter = getCampaignChapter(save.activeChapterId);
  const progress = save.journeys?.[save.activeChapterId];
  if (!chapter?.journey || !progress || progress.completed) return null;
  const stage = chapter.journey.stages.find((s) => s.id === progress.stageId);
  if (!stage || stage.kind !== "camp") return null;
  const camp = save.activeCamp;
  if (!camp || camp.stageId !== stage.id || camp.encounterId !== stage.encounter.id) return null;
  return { chapter, stage, camp };
}

function campMapFromStage(stage: CampaignCampStage): ArenaMap {
  return {
    width: stage.encounter.map.width,
    height: stage.encounter.map.height,
    walls: [...stage.encounter.map.walls],
    ...(stage.encounter.map.transparentWalls?.length
      ? { transparentWalls: [...stage.encounter.map.transparentWalls] }
      : {}),
    ...(stage.encounter.map.visionWalls?.length
      ? { visionWalls: [...stage.encounter.map.visionWalls] }
      : {}),
    background: stage.encounter.map.background,
    scenarioName: stage.encounter.map.scenarioName,
  };
}

function toTableScene(
  stage: CampaignCampStage,
  party: readonly CharacterBuild[],
  camp: CampaignCampState,
): TableSceneState {
  const base = createCampSceneState(party, camp.seed, { initialMode: "story-camp" });
  return {
    ...base,
    sceneId: stage.id,
    title: stage.title,
    map: campMapFromStage(stage),
    placements: structuredClone(camp.placements),
    partyAlerted: camp.partyAlerted,
  };
}

function buildCampObservers(
  party: readonly CharacterBuild[],
  placements: Record<string, TableHeroPlacement>,
): VisionObserver[] {
  return party.map((hero) => {
    const placement = placements[hero.id];
    const race = getRace(hero.raceId);
    return {
      id: hero.id,
      name: hero.name,
      position: placement ? { ...placement.position } : { x: 6, y: 4 },
      size: race.size,
      profile: resolveVisionProfile({
        raceId: hero.raceId,
        stance: placement?.stance ?? "awake",
      }),
    };
  });
}

export function syncCampVision(
  stage: CampaignCampStage,
  party: readonly CharacterBuild[],
  placements: Record<string, TableHeroPlacement>,
  vision: SessionVisionState,
): SessionVisionState {
  const map = campMapFromStage(stage);
  const observers = buildCampObservers(party, placements);
  const actorPositions = new Map<string, Position>();
  const actorFacings = new Map<string, number>();
  for (const [heroId, placement] of Object.entries(placements)) {
    actorPositions.set(heroId, placement.position);
    actorFacings.set(heroId, placement.facing);
  }
  const opaqueWalls = getVisionOpaqueWalls(map);
  const maxMult = observers.reduce(
    (best, obs) => Math.max(best, obs.profile.lowLightMultiplier),
    1,
  );
  const lightField = computeLightField(map, vision.lightSources, {
    actorPositions,
    actorFacings,
    opaqueWalls,
    maxMultiplier: Math.max(2, maxMult),
  });

  const cellCount = map.width * map.height;
  const nextExplored: Record<string, string> = { ...vision.exploredByKey };
  const allGrids: Uint8Array[] = [];

  for (const observer of observers) {
    const prev = decodeExploredBitset(nextExplored[observer.id], cellCount);
    const live = computeObserverVision(map, observer, {
      ambientLight: vision.ambientLight,
      lightField,
      explored: prev,
      gmOverride: vision.gmOverride,
      opaqueWalls,
    });
    allGrids.push(live);
    nextExplored[observer.id] = encodeExploredBitset(accumulateExplored(prev, live));
  }

  if (allGrids.length > 0) {
    const prevParty = decodeExploredBitset(nextExplored.party, cellCount);
    const mergedParty = mergeVisionGrids(allGrids, cellCount);
    nextExplored.party = encodeExploredBitset(accumulateExplored(prevParty, mergedParty));
  }

  return {
    ...vision,
    exploredByKey: nextExplored,
  };
}

export function createCampaignCampState(
  stage: CampaignCampStage,
  party: readonly CharacterBuild[],
  attempt = 1,
): CampaignCampState {
  const seed = deterministicEncounterSeed(stage.encounter.baseSeed, [...party], attempt);
  const scene = createCampSceneState(party, seed, { initialMode: "story-camp" });
  const campfireLight: LightSource = stage.encounter.vision?.lightSources[0]
    ? structuredClone(stage.encounter.vision.lightSources[0])
    : {
        id: "ch05-camp-campfire",
        label: LIGHT_SOURCE_PRESETS.campfire.label,
        kind: "campfire",
        anchor: { kind: "cell", position: { ...CAMPFIRE_CELL } },
        brightFeet: LIGHT_SOURCE_PRESETS.campfire.brightFeet,
        dimFeet: LIGHT_SOURCE_PRESETS.campfire.dimFeet,
        active: true,
        colorHex: LIGHT_SOURCE_PRESETS.campfire.colorHex,
      };
  const initialVision = createInitialSessionVisionState({
    enabled: true,
    mode: "individual",
    ambientLight: "darkness",
    lightSources: [campfireLight],
  });
  const syncedVision = syncCampVision(stage, party, scene.placements, initialVision);

  return {
    stageId: stage.id,
    encounterId: stage.encounter.id,
    phase: "setup",
    seed,
    placements: scene.placements,
    partyAlerted: false,
    activeCue: null,
    check: null,
    revealedEnemies: [],
    vision: syncedVision,
  };
}

/**
 * Reconciles camp placements when the party roster changes in Co-op before night watch starts.
 */
export function reconcileCampParty(
  stage: CampaignCampStage,
  camp: CampaignCampState,
  party: readonly CharacterBuild[],
): CampaignCampState {
  const fresh = createCampSceneState(party, camp.seed, { initialMode: "story-camp" });
  const occupied = new Set<string>(stage.encounter.map.walls);
  const placements: Record<string, TableHeroPlacement> = {};

  for (const hero of party) {
    const existing = camp.placements[hero.id];
    if (existing && !occupied.has(`${existing.position.x},${existing.position.y}`)) {
      placements[hero.id] = structuredClone(existing);
      occupied.add(`${existing.position.x},${existing.position.y}`);
    }
  }
  for (const hero of party) {
    if (placements[hero.id]) continue;
    let slot = fresh.placements[hero.id]?.position ?? { x: 6, y: 4 };
    if (occupied.has(`${slot.x},${slot.y}`)) {
      outer: for (let y = 3; y <= 8; y += 1) {
        for (let x = 3; x <= 12; x += 1) {
          if (!occupied.has(`${x},${y}`)) {
            slot = { x, y };
            break outer;
          }
        }
      }
    }
    occupied.add(`${slot.x},${slot.y}`);
    placements[hero.id] = {
      heroId: hero.id,
      position: slot,
      facing: fresh.placements[hero.id]?.facing ?? 180,
      stance: camp.partyAlerted ? "awake" : "awake",
    };
  }

  return {
    ...camp,
    placements,
    vision: syncCampVision(stage, party, placements, camp.vision),
  };
}

function facingToward(from: Position, to: Position): number {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (dx === 0 && dy === 0) return 0;
  const deg = (Math.atan2(dx, dy) * 180) / Math.PI;
  return ((deg % 360) + 360) % 360;
}

function planRevealedCampEnemies(
  chapter: CampaignChapter,
  stage: CampaignCampStage,
  party: readonly CharacterBuild[],
  placements: Record<string, TableHeroPlacement>,
  settings: CampaignSettings | undefined,
  attempt: number,
): { plan: CampaignEncounterPlan; enemies: CampRevealedEnemy[] } {
  const effectiveSettings = settings ?? DEFAULT_CAMPAIGN_SETTINGS;
  const plan = planCampaignEncounter(
    chapter,
    [...party],
    attempt,
    stage.encounter,
    effectiveSettings,
  );
  const occupied = new Set<string>([
    ...stage.encounter.map.walls,
    ...Object.values(placements).map((p) => `${p.position.x},${p.position.y}`),
  ]);

  const enemies: CampRevealedEnemy[] = plan.units.map((unit, index) => {
    let pos = stage.encounter.enemySpawns[index % stage.encounter.enemySpawns.length]!;
    if (occupied.has(`${pos.x},${pos.y}`)) {
      const alt = stage.encounter.enemySpawns.find((cand) => !occupied.has(`${cand.x},${cand.y}`));
      if (alt) {
        pos = alt;
      } else {
        outer: for (let x = 0; x < stage.encounter.map.width; x += 1) {
          for (const y of [0, 1, stage.encounter.map.height - 1]) {
            if (!occupied.has(`${x},${y}`)) {
              pos = { x, y };
              break outer;
            }
          }
        }
      }
    }
    occupied.add(`${pos.x},${pos.y}`);
    return {
      id: `${stage.encounter.id}-enemy-${index + 1}`,
      name: unit.name,
      templateId: unit.templateId,
      ...(unit.variantCr !== undefined ? { variantCr: unit.variantCr } : {}),
      ...(unit.miniId ? { miniId: unit.miniId } : {}),
      position: { ...pos },
      facing: facingToward(pos, CAMPFIRE_CELL),
    };
  });

  return { plan, enemies };
}

export function moveHeroInCamp(
  save: CampaignSaveV1,
  heroId: string,
  destination: Position,
  timestamp?: string,
): CampaignSaveV1 {
  const ctx = getActiveCampContext(save);
  if (!ctx) return save;
  const { stage, camp } = ctx;
  if (camp.phase === "ambush_ready") return save;
  const table = toTableScene(stage, save.party, camp);
  const moved = moveSceneHero(table, heroId, destination);
  if (moved === table) return save;

  const nextVision = syncCampVision(stage, save.party, moved.placements, camp.vision);
  return bump(
    save,
    {
      activeCamp: {
        ...camp,
        placements: moved.placements,
        vision: nextVision,
        lastFeedback: undefined,
      },
    },
    timestamp,
  );
}

export function setHeroStanceInCamp(
  save: CampaignSaveV1,
  heroId: string,
  stance: HeroSceneStance,
  timestamp?: string,
): CampaignSaveV1 {
  const ctx = getActiveCampContext(save);
  if (!ctx || !VALID_STANCES.has(stance)) return save;
  const { stage, camp } = ctx;
  if (camp.phase === "ambush_ready") return save;
  if (camp.phase === "alerted" && stance === "sleeping") return save;

  const table = toTableScene(stage, save.party, camp);
  const updated = setHeroStance(table, heroId, stance);
  if (updated === table) return save;

  const nextVision = syncCampVision(stage, save.party, updated.placements, camp.vision);
  let activeCue = camp.activeCue;
  if (activeCue && camp.phase === "watch_cue") {
    const watchIds = save.party
      .filter((h) => updated.placements[h.id]?.stance === "watch")
      .map((h) => h.id);
    activeCue = { ...activeCue, eligibleHeroIds: watchIds };
  }

  return bump(
    save,
    {
      activeCamp: {
        ...camp,
        placements: updated.placements,
        activeCue,
        vision: nextVision,
        lastFeedback: undefined,
      },
    },
    timestamp,
  );
}

export function toggleHeroLightInCamp(
  save: CampaignSaveV1,
  heroId: string,
  itemId: HeroLightItemId,
  active: boolean,
  timestamp?: string,
): CampaignSaveV1 {
  const ctx = getActiveCampContext(save);
  if (!ctx) throw new Error("Acampamento não está ativo.");
  const { stage, camp } = ctx;
  const hero = save.party.find((h) => h.id === heroId);
  if (!hero) throw new Error("Herói não encontrado no grupo.");
  if (!heroOwnedLightItems(hero).some((item) => item.id === itemId)) {
    throw new Error("Herói não possui esta fonte de luz na mochila.");
  }

  const nextVision: SessionVisionState = structuredClone(camp.vision);
  const sourceId = heroLightSourceId(hero.id, itemId);
  const preset = LIGHT_SOURCE_PRESETS[itemId];
  const existingIdx = nextVision.lightSources.findIndex((s) => s.id === sourceId);

  if (active) {
    const source: LightSource = {
      id: sourceId,
      label: `${preset.label} (${hero.name})`,
      kind: itemId,
      anchor: { kind: "actor", actorId: hero.id },
      brightFeet: preset.brightFeet,
      dimFeet: preset.dimFeet,
      active: true,
      colorHex: preset.colorHex,
    };
    if (existingIdx >= 0) nextVision.lightSources[existingIdx] = source;
    else nextVision.lightSources.push(source);
  } else if (existingIdx >= 0) {
    nextVision.lightSources.splice(existingIdx, 1);
  }

  const synced = syncCampVision(stage, save.party, camp.placements, nextVision);
  return bump(
    save,
    {
      activeCamp: {
        ...camp,
        vision: synced,
      },
    },
    timestamp,
  );
}

export function startCampNightWatch(
  save: CampaignSaveV1,
  timestamp?: string,
): CampaignSaveV1 {
  const ctx = getActiveCampContext(save);
  if (!ctx) return save;
  const { chapter, stage, camp } = ctx;
  if (camp.phase !== "setup") return save;

  const progress = save.journeys?.[chapter.id];
  const attempt = (progress?.encounterAttempts[stage.encounter.id] ?? 0) + 1;
  const watchHeroIds = save.party
    .filter((hero) => camp.placements[hero.id]?.stance === "watch")
    .map((hero) => hero.id);

  // Without any hero keeping watch, raiders reach the perimeter unseen -> ambush!
  if (watchHeroIds.length === 0) {
    const { plan, enemies } = planRevealedCampEnemies(
      chapter,
      stage,
      save.party,
      camp.placements,
      save.settings,
      attempt,
    );
    const sleepingCount = save.party.filter(
      (h) => camp.placements[h.id]?.stance === "sleeping",
    ).length;
    return bump(
      save,
      {
        activeCamp: {
          ...camp,
          phase: "ambush_ready",
          partyAlerted: false,
          activeCue: null,
          revealedEnemies: enemies,
          plan,
          outcomeNotice:
            sleepingCount > 0
              ? `Ninguém assumiu a vigília. Os batedores orcs cercaram a orla da clareira no escuro — ${sleepingCount} ${sleepingCount === 1 ? "herói dormindo começará Caído" : "heróis dormindo começarão Caídos"}.`
              : "Ninguém assumiu a vigília. Os batedores orcs alcançaram a orla da clareira antes que o grupo reagisse.",
          lastFeedback: undefined,
        },
      },
      timestamp,
    );
  }

  const cueId = CAMP_STORY_CUE_IDS[Math.abs(camp.seed) % CAMP_STORY_CUE_IDS.length]!;
  const table = toTableScene(stage, save.party, camp);
  const nowMs = timestamp ? Date.parse(timestamp) || 1_000 : Date.now();
  const { record } = fireSceneCue(table, cueId, nowMs, {
    audience: { kind: "watch_only" },
  });
  if (!record) return save;

  const quizChoices = buildPerceptionQuizChoices(record, camp.seed);
  const activeCue: CampActiveCueState = {
    cueId: record.cueId,
    cueOccurrenceId: record.cueOccurrenceId,
    firedAt: record.firedAt,
    ...(record.spec.soundId ? { soundId: record.spec.soundId } : {}),
    ...(record.spec.visual ? { visual: structuredClone(record.spec.visual) } : {}),
    origin: { ...record.spec.origin },
    eligibleHeroIds: [...watchHeroIds],
    accessibleAmbientText: record.spec.accessibleAmbientText,
    quizChoices,
    wrongAttempts: 0,
  };

  return bump(
    save,
    {
      activeCamp: {
        ...camp,
        phase: "watch_cue",
        activeCue,
        revealedEnemies: [],
        outcomeNotice:
          "A noite avança em silêncio até que um ruído discreto ecoa na orla da mata. Quem está de guarda pode reagir em “Percebi algo!” ou ignorar o barulho.",
        lastFeedback: undefined,
      },
    },
    timestamp,
  );
}

export function resolveCampPerception(
  save: CampaignSaveV1,
  input: {
    heroId: string;
    skillId: "listen" | "spot";
    stimulusChoiceId?: string;
    accessibleBypass?: boolean;
  },
  timestamp?: string,
): CampaignSaveV1 {
  const ctx = getActiveCampContext(save);
  if (!ctx) return save;
  const { chapter, stage, camp } = ctx;
  if (camp.phase !== "watch_cue" || !camp.activeCue) return save;

  const placement = camp.placements[input.heroId];
  if (!placement || placement.stance !== "watch") {
    return bump(
      save,
      {
        activeCamp: {
          ...camp,
          lastFeedback: "Apenas um herói de guarda pode reagir ao sinal da vigília.",
        },
      },
      timestamp,
    );
  }

  // Attention challenge verification (with accessible bypass so audio/timing never blocks progress)
  if (!input.accessibleBypass) {
    const picked = camp.activeCue.quizChoices.find((c) => c.id === input.stimulusChoiceId);
    if (!picked || !picked.isCorrect) {
      return bump(
        save,
        {
          activeCamp: {
            ...camp,
            activeCue: {
              ...camp.activeCue,
              wrongAttempts: camp.activeCue.wrongAttempts + 1,
            },
            lastFeedback:
              "Não foi esse o ruído na orla da mata. Ouça novamente ou use a opção acessível para rolar Ouvir/Observar diretamente.",
          },
        },
        timestamp,
      );
    }
  }

  const cueSpec = getCampCue(camp.activeCue.cueId);
  if (!cueSpec) return save;

  const nowMs = timestamp ? Date.parse(timestamp) || 2_000 : Date.now();
  const table = toTableScene(stage, save.party, camp);
  const { state: firedTable, record } = fireSceneCue(table, cueSpec, camp.activeCue.firedAt, {
    audience: { kind: "watch_only" },
  });
  if (!record) return save;

  const { check, error } = resolveScenePerceptionCheck(
    firedTable,
    {
      heroId: input.heroId,
      skillId: input.skillId,
      cueOccurrenceId: record.cueOccurrenceId,
    },
    nowMs,
  );
  if (error || !check) {
    return bump(
      save,
      {
        activeCamp: {
          ...camp,
          lastFeedback: error ?? "Não foi possível rolar o teste de percepção.",
        },
      },
      timestamp,
    );
  }

  const progress = save.journeys?.[chapter.id];
  const attempt = (progress?.encounterAttempts[stage.encounter.id] ?? 0) + 1;

  if (check.success) {
    const alertedTable = alertCampParty(table);
    const nextPlacements = alertedTable.placements;
    const { plan, enemies } = planRevealedCampEnemies(
      chapter,
      stage,
      save.party,
      nextPlacements,
      save.settings,
      attempt,
    );
    const nextVision = syncCampVision(stage, save.party, nextPlacements, camp.vision);
    return bump(
      save,
      {
        activeCamp: {
          ...camp,
          phase: "alerted",
          placements: nextPlacements,
          partyAlerted: true,
          activeCue: null,
          check,
          revealedEnemies: enemies,
          plan,
          vision: nextVision,
          outcomeNotice: `${check.heroName} identificou a movimentação (${check.skillName} ${check.total} vs CD ${check.dc}) e alertou o acampamento a tempo! Todos estão de pé: enfrentem os batedores ou recuem discretamente rumo à ponte sem entrar em combate.`,
          lastFeedback: undefined,
        },
      },
      timestamp,
    );
  }

  // Perception failed -> raiders reach perimeter before camp wakes up
  const { plan, enemies } = planRevealedCampEnemies(
    chapter,
    stage,
    save.party,
    camp.placements,
    save.settings,
    attempt,
  );
  const sleepingCount = save.party.filter(
    (h) => camp.placements[h.id]?.stance === "sleeping",
  ).length;
  return bump(
    save,
    {
      activeCamp: {
        ...camp,
        phase: "ambush_ready",
        partyAlerted: false,
        activeCue: null,
        check,
        revealedEnemies: enemies,
        plan,
        outcomeNotice:
          sleepingCount > 0
            ? `${check.heroName} não distinguiu a aproximação a tempo (${check.skillName} ${check.total} vs CD ${check.dc}). Os batedores orcs cercaram o acampamento — ${sleepingCount} ${sleepingCount === 1 ? "herói dormindo começará Caído" : "heróis dormindo começarão Caídos"}.`
            : `${check.heroName} não distinguiu a aproximação a tempo (${check.skillName} ${check.total} vs CD ${check.dc}). Os batedores orcs surgem na orla da clareira.`,
        lastFeedback: undefined,
      },
    },
    timestamp,
  );
}

export function ignoreCampCueToAmbush(
  save: CampaignSaveV1,
  timestamp?: string,
): CampaignSaveV1 {
  const ctx = getActiveCampContext(save);
  if (!ctx) return save;
  const { chapter, stage, camp } = ctx;
  if (camp.phase !== "watch_cue") return save;

  const progress = save.journeys?.[chapter.id];
  const attempt = (progress?.encounterAttempts[stage.encounter.id] ?? 0) + 1;
  const { plan, enemies } = planRevealedCampEnemies(
    chapter,
    stage,
    save.party,
    camp.placements,
    save.settings,
    attempt,
  );
  const sleepingCount = save.party.filter(
    (h) => camp.placements[h.id]?.stance === "sleeping",
  ).length;
  return bump(
    save,
    {
      activeCamp: {
        ...camp,
        phase: "ambush_ready",
        partyAlerted: false,
        activeCue: null,
        revealedEnemies: enemies,
        plan,
        outcomeNotice:
          sleepingCount > 0
            ? `O ruído foi ignorado. Momentos depois, batedores orcs avançam pela borda escura da clareira — ${sleepingCount} ${sleepingCount === 1 ? "herói dormindo começará Caído" : "heróis dormindo começarão Caídos"}.`
            : "O ruído foi ignorado. Momentos depois, batedores orcs surgem na borda escura da clareira.",
        lastFeedback: undefined,
      },
    },
    timestamp,
  );
}

/**
 * Allows an alerted party to withdraw cleanly toward Ponte dos Exilados without fighting.
 * Grants ZERO combat XP and ZERO loot ("sem XP de luta não realizada").
 */
export function evadeCampEncounter(
  save: CampaignSaveV1,
  timestamp?: string,
): CampaignSaveV1 {
  const ctx = getActiveCampContext(save);
  if (!ctx) return save;
  const { chapter, stage, camp } = ctx;
  const progress = save.journeys?.[chapter.id];
  if (!progress || progress.completed) return save;
  if (camp.phase !== "alerted" || !camp.partyAlerted) return save;
  if (progress.rewards[stage.encounter.id]) return save;
  if (!chapter.journey?.stages.some((item) => item.id === stage.nextStageId)) return save;

  const nextEvents = [...new Set([...progress.events, stage.alertedEvent, stage.avoidEvent])];
  const nextProgress = {
    ...progress,
    stageId: stage.nextStageId,
    completedStageIds: [...new Set([...progress.completedStageIds, stage.id])],
    events: nextEvents,
  };

  return bump(
    save,
    {
      phase: "chapter_scene",
      activeCamp: null,
      activeCombat: null,
      activeCombatVision: null,
      checkpoint: null,
      lastEncounterSummary: null,
      postCombat: null,
      journeys: {
        ...(save.journeys ?? {}),
        [chapter.id]: nextProgress,
      },
    },
    timestamp,
  );
}

/**
 * Lightweight CombatState used to render the 3D campfire clearing during the playable camp stage.
 * Guarantees ZERO enemy tokens before perception succeeds or ambush erupts.
 */
export function buildCampPreviewCombat(
  stage: CampaignCampStage,
  camp: CampaignCampState,
  party: readonly CharacterBuild[],
  companions?: readonly AnimalCompanionRecord[],
): CombatState {
  const map = campMapFromStage(stage);
  const partyCombatants: Combatant[] = party.map((hero) => {
    const placement = camp.placements[hero.id] ?? {
      heroId: hero.id,
      position: { x: 6, y: 4 },
      facing: 180,
      stance: "awake" as const,
    };
    const c = combatantFromBuild(hero, { ...placement.position });
    c.facing = placement.facing;
    return c;
  });

  const enemiesVisible = camp.phase === "alerted" || camp.phase === "ambush_ready";
  const monsterCombatants: Combatant[] = enemiesVisible
    ? camp.revealedEnemies.map((enemy) => {
        const def = adaptiveMonster({
          templateId: enemy.templateId,
          variantCr: enemy.variantCr,
          miniId: enemy.miniId,
          name: enemy.name,
        });
        const m = makeCombatant({
          id: enemy.id,
          name: enemy.name,
          team: "monsters",
          kind: "monster",
          miniId: enemy.miniId ?? def.id,
          templateId: def.id,
          hitDiceText: def.hitDice,
          specialQualitiesText: def.specialQualitiesText,
          position: { ...enemy.position },
          abilities: def.abilities,
          hp: def.hp,
          bab: def.bab,
          attacks: def.attacks,
          size: def.size,
          armorBonus: def.armorBonus,
          shieldBonus: def.shieldBonus,
          naturalArmor: def.naturalArmor,
          speed: def.speed,
          flySpeed: def.flySpeed,
          flyManeuverability: def.flyManeuverability,
          reachFeet: def.reachFeet || 5,
          intelligence: def.intelligence,
          cr: def.cr,
          undead: def.undead,
          construct: def.construct,
          swarm: def.swarm,
          amorphous: def.amorphous,
          allAroundVision: def.allAroundVision,
          critImmune: def.critImmune,
          incorporeal: def.incorporeal,
          creatureType: def.type,
        });
        m.facing = enemy.facing;
        return m;
      })
    : [];

  const extraOccupied = new Set<string>([keyOf(CAMPFIRE_CELL)]);
  for (const enemy of monsterCombatants) {
    for (const cell of footprintCells(enemy.position, enemy.size)) {
      extraOccupied.add(keyOf(cell));
    }
  }
  const activeCompanions = getActiveStoryCompanionsForParty(companions, party);
  const companionBuilt = buildCompanionCombatantsForParty({
    partyCombatants,
    ownerBuilds: party,
    companions: activeCompanions,
    map,
    extraOccupied,
  });
  const ownerFacingById = new Map(partyCombatants.map((h) => [h.id, h.facing ?? 180]));
  for (const comp of companionBuilt.companions) {
    comp.facing = comp.companionMeta
      ? (ownerFacingById.get(comp.companionMeta.ownerCombatantId) ?? 180)
      : 180;
  }
  const fullParty = dedupeCombatantsByCompanion([
    ...partyCombatants,
    ...companionBuilt.companions,
  ]);

  return {
    seed: camp.seed,
    rngState: camp.seed,
    round: 0,
    turnIndex: 0,
    initiative: [],
    combatants: [...fullParty, ...monsterCombatants],
    map,
    log: [],
    status: "active",
    actionLog: [],
    holds: [],
    nextHoldSeq: 1,
  };
}

export function projectCampVisionForViewer(
  stage: CampaignCampStage,
  camp: CampaignCampState,
  party: readonly CharacterBuild[],
  options: { mode: "individual" | "party"; viewerHeroId?: string | null },
): ViewerVisionProjection {
  const map = campMapFromStage(stage);
  const allObservers = buildCampObservers(party, camp.placements);
  const actorPositions = new Map<string, Position>();
  const actorFacings = new Map<string, number>();
  for (const [heroId, placement] of Object.entries(camp.placements)) {
    actorPositions.set(heroId, placement.position);
    actorFacings.set(heroId, placement.facing);
  }

  const single =
    options.mode === "individual"
      ? allObservers.find((o) => o.id === options.viewerHeroId) ?? allObservers[0]
      : undefined;
  const observers =
    options.mode === "individual" ? (single ? [single] : []) : allObservers;

  const visionWithMode: SessionVisionState = {
    ...camp.vision,
    mode: options.mode,
  };

  return buildViewerVisionProjection({
    map,
    vision: visionWithMode,
    observers,
    actorPositions,
    actorFacings,
    exploredKey: options.mode === "individual" ? (single?.id ?? "party") : "party",
    heroSummary:
      options.mode === "individual" && single
        ? { heroId: single.id, heroName: single.name ?? null }
        : { heroId: null, heroName: null },
  });
}

export function projectCampCueForViewer(
  camp: CampaignCampState | null | undefined,
  viewerHeroIds: readonly string[],
  includeAmbientCaptions = false,
): EphemeralCueBroadcast | null {
  if (!camp || camp.phase !== "watch_cue" || !camp.activeCue) return null;
  const allowed = viewerHeroIds.some((id) => camp.activeCue!.eligibleHeroIds.includes(id));
  if (!allowed) return null;
  const spec = getCampCue(camp.activeCue.cueId);
  return {
    cueOccurrenceId: camp.activeCue.cueOccurrenceId,
    firedAt: camp.activeCue.firedAt,
    kind: spec?.kind ?? "sound",
    ...(camp.activeCue.soundId ? { soundId: camp.activeCue.soundId } : {}),
    ...(camp.activeCue.visual ? { visual: structuredClone(camp.activeCue.visual) } : {}),
    origin: { ...camp.activeCue.origin },
    ...(includeAmbientCaptions
      ? { accessibleAmbientText: camp.activeCue.accessibleAmbientText }
      : {}),
  };
}

export function parseCampPlacements(
  raw: unknown,
  party: readonly CharacterBuild[],
  map: Pick<ArenaMap, "width" | "height" | "walls">,
): Record<string, TableHeroPlacement> | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const wallSet = new Set(map.walls);
  const occupied = new Set<string>();
  const output: Record<string, TableHeroPlacement> = {};
  for (const hero of party) {
    const entry = (raw as Record<string, unknown>)[hero.id] as Partial<TableHeroPlacement> | undefined;
    if (
      !entry ||
      entry.heroId !== hero.id ||
      !entry.position ||
      !Number.isInteger(entry.position.x) ||
      !Number.isInteger(entry.position.y) ||
      entry.position.x < 0 ||
      entry.position.y < 0 ||
      entry.position.x >= map.width ||
      entry.position.y >= map.height ||
      typeof entry.facing !== "number" ||
      !Number.isFinite(entry.facing) ||
      !VALID_STANCES.has(entry.stance as HeroSceneStance)
    ) {
      return null;
    }
    const key = `${entry.position.x},${entry.position.y}`;
    if (wallSet.has(key) || occupied.has(key)) return null;
    occupied.add(key);
    output[hero.id] = {
      heroId: hero.id,
      position: { x: entry.position.x, y: entry.position.y },
      facing: entry.facing,
      stance: entry.stance!,
    };
  }
  return output;
}

export function parseCampaignCampState(
  raw: unknown,
  stage: CampaignCampStage,
  party: readonly CharacterBuild[],
): CampaignCampState | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const data = raw as Partial<CampaignCampState>;
  if (
    data.stageId !== stage.id ||
    data.encounterId !== stage.encounter.id ||
    !VALID_CAMP_PHASES.has(data.phase as CampaignCampPhase) ||
    typeof data.seed !== "number" ||
    !Number.isSafeInteger(data.seed) ||
    typeof data.partyAlerted !== "boolean"
  ) {
    return null;
  }

  const placements = parseCampPlacements(data.placements, party, stage.encounter.map);
  if (!placements) return null;

  const parsedVision = parseSessionVisionState(data.vision, stage.encounter.map);
  if (!parsedVision) return null;

  if (data.plan !== undefined && !isSavedAdaptivePlan(data.plan)) return null;

  const revealedEnemies: CampRevealedEnemy[] = [];
  if (Array.isArray(data.revealedEnemies)) {
    for (const enemy of data.revealedEnemies) {
      if (
        !enemy ||
        typeof enemy.id !== "string" ||
        typeof enemy.name !== "string" ||
        typeof enemy.templateId !== "string" ||
        !enemy.position ||
        !Number.isInteger(enemy.position.x) ||
        !Number.isInteger(enemy.position.y) ||
        enemy.position.x < 0 ||
        enemy.position.y < 0 ||
        enemy.position.x >= stage.encounter.map.width ||
        enemy.position.y >= stage.encounter.map.height ||
        typeof enemy.facing !== "number" ||
        !Number.isFinite(enemy.facing)
      ) {
        return null;
      }
      revealedEnemies.push({
        id: enemy.id,
        name: enemy.name,
        templateId: enemy.templateId,
        ...(typeof enemy.variantCr === "number" ? { variantCr: enemy.variantCr } : {}),
        ...(enemy.miniId ? { miniId: enemy.miniId } : {}),
        position: { x: enemy.position.x, y: enemy.position.y },
        facing: enemy.facing,
      });
    }
  }

  // Enforce anti-leak invariant: setup & watch_cue NEVER carry revealedEnemies.
  if ((data.phase === "setup" || data.phase === "watch_cue") && revealedEnemies.length > 0) {
    return null;
  }

  let activeCue: CampActiveCueState | null = null;
  if (data.activeCue) {
    const c = data.activeCue;
    if (
      typeof c.cueId !== "string" ||
      typeof c.cueOccurrenceId !== "string" ||
      typeof c.firedAt !== "number" ||
      !c.origin ||
      !Number.isInteger(c.origin.x) ||
      !Number.isInteger(c.origin.y) ||
      !Array.isArray(c.eligibleHeroIds) ||
      typeof c.accessibleAmbientText !== "string" ||
      !Array.isArray(c.quizChoices)
    ) {
      return null;
    }
    activeCue = {
      cueId: c.cueId,
      cueOccurrenceId: c.cueOccurrenceId,
      firedAt: c.firedAt,
      ...(typeof c.soundId === "string" ? { soundId: c.soundId } : {}),
      ...(c.visual ? { visual: structuredClone(c.visual) } : {}),
      origin: { x: c.origin.x, y: c.origin.y },
      eligibleHeroIds: c.eligibleHeroIds.filter((id): id is string => typeof id === "string"),
      accessibleAmbientText: c.accessibleAmbientText,
      quizChoices: c.quizChoices
        .filter(
          (q): q is PerceptionQuizChoice =>
            Boolean(q && typeof q.id === "string" && typeof q.label === "string" && typeof q.isCorrect === "boolean"),
        )
        .map((q) => ({ id: q.id, label: q.label, isCorrect: q.isCorrect })),
      wrongAttempts: typeof c.wrongAttempts === "number" && c.wrongAttempts >= 0 ? Math.floor(c.wrongAttempts) : 0,
    };
  }

  return {
    stageId: data.stageId,
    encounterId: data.encounterId,
    phase: data.phase!,
    seed: data.seed,
    placements,
    partyAlerted: data.partyAlerted,
    activeCue,
    check: data.check ? structuredClone(data.check) : null,
    revealedEnemies,
    ...(data.plan ? { plan: structuredClone(data.plan) } : {}),
    vision: parsedVision,
    ...(typeof data.outcomeNotice === "string" ? { outcomeNotice: data.outcomeNotice } : {}),
    ...(typeof data.lastFeedback === "string" ? { lastFeedback: data.lastFeedback } : {}),
  };
}
