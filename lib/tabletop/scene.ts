import { getOneShotSounds, getSoundEntry } from "@/lib/audio/sound-catalog";
import { getMonster } from "@/lib/data/srd";
import { combatantFromBuild, findSkillLine, summarizeBuild } from "@/lib/game/build-character";
import { startCombat } from "@/lib/rules/combat/engine";
import type { InteractiveRollConfig } from "@/lib/rules/interactive-rolls";
import { makeCombatant, numberedMonsterNames } from "@/lib/rules/combat/factory";
import { addCondition } from "@/lib/rules/conditions";
import { createRng, rollD20 } from "@/lib/rules/dice";
import type {
  ArenaMap,
  CharacterBuild,
  CombatState,
  Combatant,
  Position,
} from "@/lib/rules/types";

export type HeroSceneStance = "watch" | "awake" | "seated" | "sleeping";

export type CueKind = "sound" | "silhouette_pass" | "prop_twitch" | "glint" | "mixed";

export type CueSoundId = string;

export type CueAudience =
  | { kind: "watch_only" }
  | { kind: "awake_only" }
  | { kind: "all" }
  | { kind: "specific_heroes"; heroIds: string[] }
  | { kind: "within_radius"; radiusCells: number };

export interface SceneCueVisualSpec {
  effect: "silhouette_pass" | "bush_rustle" | "chest_twitch" | "rune_glint";
  from: Position;
  to?: Position;
  /** Low opacity for translucent passing shadows (0.08–0.30, default 0.16). */
  opacity?: number;
  durationMs: number;
  silhouettePreset?: "small" | "medium" | "quadruped";
}

export interface SceneCueSpec {
  id: string;
  version: 1;
  /** Internal label shown ONLY to GM/director, never to players before resolution. */
  labelInternal: string;
  kind: CueKind;
  soundId?: CueSoundId;
  visual?: SceneCueVisualSpec;
  origin: Position;
  defaultAudience: CueAudience;
  eligibleSkills: ("listen" | "spot" | "search")[];
  baseDc: number;
  noticeWindowMs: number;
  /** Used ONLY when a player explicitly enables opt-in ambient captions. */
  accessibleAmbientText: string;
  successNarrative: string;
  failureNarrative: string;
}

/**
 * Ephemeral public cue payload sent only to eligible viewers.
 * Never carries hidden monster IDs, HP, AC, DC, or internal GM labels.
 */
export interface EphemeralCueBroadcast {
  cueOccurrenceId: string;
  firedAt: number;
  kind: CueKind;
  soundId?: CueSoundId;
  visual?: SceneCueVisualSpec;
  origin: Position;
  /** Populated only if the viewer opted into accessible ambient captions. */
  accessibleAmbientText?: string;
}

export interface TableHeroPlacement {
  heroId: string;
  position: Position;
  facing: number;
  stance: HeroSceneStance;
}

export interface FiredCueRecord {
  cueOccurrenceId: string;
  cueId: string;
  firedAt: number;
  expiresAt: number;
  audience: CueAudience;
  eligibleHeroIds: string[];
  broadcast: EphemeralCueBroadcast;
  spec: SceneCueSpec;
}

export interface PerceptionDeclaration {
  id: string;
  cueOccurrenceId: string;
  heroId: string;
  declaredAt: number;
  elapsedMs: number;
  guessedKind?: CueKind;
  clickedPos?: Position;
  source: "hud_button" | "gm_voice";
}

export interface SceneCheckRecord {
  id: string;
  cueOccurrenceId: string;
  heroId: string;
  heroName: string;
  skillId: "listen" | "spot" | "search";
  skillName: string;
  d20: number;
  sheetBonus: number;
  stancePenalty: number;
  total: number;
  dc: number;
  success: boolean;
  narrative: string;
  rolledAt: number;
}

export interface TableSceneState {
  sceneId: string;
  title: string;
  seed: number;
  map: ArenaMap;
  party: CharacterBuild[];
  placements: Record<string, TableHeroPlacement>;
  partyAlerted: boolean;
  cueSeq: number;
  activeCue: FiredCueRecord | null;
  cueHistory: FiredCueRecord[];
  declarations: PerceptionDeclaration[];
  checks: SceneCheckRecord[];
}

export const CAMPFIRE_CELL: Position = { x: 7, y: 5 };

export const CAMPFIRE_CLEARING_MAP: ArenaMap = {
  width: 16,
  height: 11,
  walls: [
    "7,5", // fogueira central
    "4,4", // tronco / barril do acampamento
    "11,4", // caixa de suprimentos
    "4,7", // pedra / mochila
    "10,7", // pedra
    "2,2", // rocha na orla oeste
    "13,2", // rocha na orla leste
    "13,8", // tronco sul-leste
  ],
  // Fogueira e props baixos (~0,7m) bloqueiam passos, mas deixam a linha de visão passar.
  // Apenas as rochas altas da orla (2,2 e 13,2) projetam sombra visual tática.
  transparentWalls: ["7,5", "4,4", "11,4", "4,7", "10,7", "13,8"],
  scenarioName: "Acampamento na Clareira",
};

const DEFAULT_CAMP_SLOTS: Array<{ pos: Position; stance: HeroSceneStance; facing: number }> = [
  { pos: { x: 7, y: 3 }, stance: "watch", facing: 180 }, // vigia olhando para a mata norte (y-)
  { pos: { x: 5, y: 5 }, stance: "sleeping", facing: 90 }, // dormindo à esquerda da fogueira (olha leste)
  { pos: { x: 9, y: 5 }, stance: "sleeping", facing: 270 }, // dormindo à direita da fogueira (olha oeste)
  { pos: { x: 7, y: 7 }, stance: "sleeping", facing: 180 }, // dormindo ao sul da fogueira (olha norte)
  { pos: { x: 6, y: 6 }, stance: "sleeping", facing: 135 },
  { pos: { x: 8, y: 6 }, stance: "sleeping", facing: 225 },
];

export const CAMP_SCENE_CUES: readonly SceneCueSpec[] = [
  {
    id: "camp-twig-snap",
    version: 1,
    labelInternal: "Estalo de galho quebrado (mata norte)",
    kind: "sound",
    soundId: "twig-snap",
    origin: { x: 7, y: 1 },
    defaultAudience: { kind: "watch_only" },
    eligibleSkills: ["listen"],
    baseDc: 12,
    noticeWindowMs: 25_000,
    accessibleAmbientText: "Um galho seco estala discretamente na orla norte.",
    successNarrative:
      "Você distingue o peso de passos contidos entre as árvores ao norte — algo se aproxima devagar pela borda da clareira.",
    failureNarrative:
      "Você força os ouvidos em direção à escuridão, mas o crepitar da fogueira e o vento nas folhas encobrem a origem exata do ruído.",
  },
  {
    id: "camp-shadow-pass",
    version: 1,
    labelInternal: "Vulto de baixa opacidade (entre as árvores)",
    kind: "silhouette_pass",
    visual: {
      effect: "silhouette_pass",
      from: { x: 3, y: 1 },
      to: { x: 12, y: 1 },
      opacity: 0.16,
      durationMs: 1700,
      silhouettePreset: "medium",
    },
    origin: { x: 7, y: 1 },
    defaultAudience: { kind: "watch_only" },
    eligibleSkills: ["spot"],
    baseDc: 14,
    noticeWindowMs: 25_000,
    accessibleAmbientText: "Uma sombra tênue desliza rapidamente pela borda escura das árvores.",
    successNarrative:
      "Mesmo sob a penumbra, você acompanha o contorno furtivo se abaixando atrás dos troncos ao norte — há mais de uma criatura rondando o acampamento.",
    failureNarrative:
      "Quando você fixa o olhar na orla da mata, só vê troncos imóveis e o balanço das sombras da fogueira.",
  },
  {
    id: "camp-bush-rustle",
    version: 1,
    labelInternal: "Arbusto mexendo na borda leste",
    kind: "mixed",
    soundId: "footsteps-leaves",
    visual: {
      effect: "bush_rustle",
      from: { x: 12, y: 3 },
      durationMs: 1350,
    },
    origin: { x: 12, y: 3 },
    defaultAudience: { kind: "awake_only" },
    eligibleSkills: ["spot", "listen"],
    baseDc: 13,
    noticeWindowMs: 25_000,
    accessibleAmbientText: "Folhas secas farfalham brevemente na borda leste da clareira.",
    successNarrative:
      "O movimento vai contra a direção do vento: alguma coisa se posicionou atrás das pedras a leste para flanquear o acampamento.",
    failureNarrative:
      "A folhagem volta a ficar imóvel; pode ter sido apenas uma rajada de vento ou um animal pequeno.",
  },
];

const CUE_MAP = new Map(CAMP_SCENE_CUES.map((cue) => [cue.id, cue]));

const SKILL_LABELS: Record<"listen" | "spot" | "search", string> = {
  listen: "Ouvir",
  spot: "Observar",
  search: "Procurar",
};

export const NEUTRAL_NO_PERCEPTION_MESSAGE = "Nada fora do comum se destacou neste momento.";

export function getCampCue(cueId: string): SceneCueSpec | undefined {
  return CUE_MAP.get(cueId);
}

/**
 * Turns any sound from the 48-sound RPG catalog into a full tabletop perception SceneCueSpec.
 */
export function buildSoundCueSpec(
  soundId: string,
  options?: {
    origin?: Position;
    audience?: CueAudience;
    dcOverride?: number;
  },
): SceneCueSpec | null {
  const entry = getSoundEntry(soundId);
  if (!entry) return null;
  return {
    id: `sound:${entry.id}`,
    version: 1,
    labelInternal: entry.name,
    kind: "sound",
    soundId: entry.id,
    origin: options?.origin ? { ...options.origin } : { x: 7, y: 1 },
    defaultAudience: options?.audience ?? { kind: "watch_only" },
    eligibleSkills: ["listen"],
    baseDc: options?.dcOverride ?? entry.defaultListenDc ?? 12,
    noticeWindowMs: 25_000,
    accessibleAmbientText: entry.accessibleAmbientText,
    successNarrative: entry.successNarrative,
    failureNarrative: entry.failureNarrative,
  };
}

export interface PerceptionQuizChoice {
  id: string;
  label: string;
  isCorrect: boolean;
}

/**
 * Generates 4 plausible, non-spoilery stimulus choices (1 true + 3 distractors) for ANY fired cue,
 * whether visual (low-opacity shadow) or any of the 48 sounds in the GM catalog.
 */
export function buildPerceptionQuizChoices(record: FiredCueRecord, seed: number): PerceptionQuizChoice[] {
  const rng = createRng(hashSeed(seed, record.cueOccurrenceId, "quiz"));
  let correctLabel: string;
  let excludeSoundId: string | undefined;

  if (record.spec.kind === "silhouette_pass") {
    correctLabel = "Um vulto de baixa opacidade passando nas sombras";
  } else if (record.spec.kind === "mixed" && record.spec.visual?.effect === "bush_rustle") {
    correctLabel = "Galhos e arbustos se mexendo com folhas secas";
    excludeSoundId = record.spec.soundId;
  } else {
    const entry = record.spec.soundId ? getSoundEntry(record.spec.soundId) : undefined;
    correctLabel = entry?.stimulusChoiceLabel ?? record.spec.labelInternal;
    excludeSoundId = entry?.id;
  }

  const pool = getOneShotSounds().filter(
    (s) => s.id !== excludeSoundId && s.stimulusChoiceLabel !== correctLabel,
  );
  const distractors: PerceptionQuizChoice[] = [];
  const used = new Set<string>([correctLabel]);

  // Include a visual distractor when the real cue was audio, to keep choices varied and believable
  if (record.spec.kind === "sound") {
    const visualLabel = "Um vulto tênue passando entre as sombras";
    used.add(visualLabel);
    distractors.push({ id: "distractor-visual", label: visualLabel, isCorrect: false });
  }

  let guard = 0;
  while (distractors.length < 3 && pool.length > 0 && guard < 40) {
    guard += 1;
    const pick = pool[Math.floor(rng.next() * pool.length)]!;
    if (used.has(pick.stimulusChoiceLabel)) continue;
    used.add(pick.stimulusChoiceLabel);
    distractors.push({
      id: `distractor-${pick.id}`,
      label: pick.stimulusChoiceLabel,
      isCorrect: false,
    });
  }

  const choices: PerceptionQuizChoice[] = [
    { id: "correct-stimulus", label: correctLabel, isCorrect: true },
    ...distractors.slice(0, 3),
  ];

  // Deterministic Fisher-Yates shuffle
  for (let i = choices.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng.next() * (i + 1));
    [choices[i], choices[j]] = [choices[j]!, choices[i]!];
  }
  return choices;
}

function hashSeed(base: number, ...parts: string[]): number {
  let h = (0x811c9dc5 ^ (base >>> 0)) >>> 0;
  for (const part of parts) {
    for (let i = 0; i < part.length; i += 1) {
      h ^= part.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    h ^= 0xff;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h === 0 ? 0x9e3779b9 : h;
}

function facingBetween(from: Position, to: Position): number {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (dx === 0 && dy === 0) return 180;
  const deg = (Math.atan2(dx, dy) * 180) / Math.PI;
  return ((deg % 360) + 360) % 360;
}

function pickInitialWatchIndex(party: readonly CharacterBuild[]): number {
  if (party.length === 0) return 0;
  // Prefer a ranger/rogue or whoever has the highest Listen+Spot total as initial night watch.
  let bestIdx = 0;
  let bestScore = -Infinity;
  party.forEach((hero, index) => {
    const summary = summarizeBuild(hero);
    const listen = summary.skills.find((s) => s.id === "listen")?.total ?? 0;
    const spot = summary.skills.find((s) => s.id === "spot")?.total ?? 0;
    const score = listen + spot + (hero.classId === "ranger" ? 2 : 0);
    if (score > bestScore) {
      bestScore = score;
      bestIdx = index;
    }
  });
  return bestIdx;
}

const STORY_CAMP_SLOTS: Array<{ pos: Position; facing: number }> = [
  { pos: { x: 6, y: 4 }, facing: 135 },
  { pos: { x: 8, y: 4 }, facing: 225 },
  { pos: { x: 5, y: 5 }, facing: 90 },
  { pos: { x: 9, y: 5 }, facing: 270 },
  { pos: { x: 6, y: 6 }, facing: 45 },
  { pos: { x: 8, y: 6 }, facing: 315 },
];

export function createCampSceneState(
  party: readonly CharacterBuild[],
  seed = 7701,
  options?: { initialMode?: "gm-demo" | "story-camp" },
): TableSceneState {
  const heroes = party.slice(0, 6);
  const placements: Record<string, TableHeroPlacement> = {};

  if (options?.initialMode === "story-camp") {
    // Story camp never auto-converts heroes into sleeping: players choose who sits, sleeps, or keeps watch.
    heroes.forEach((hero, index) => {
      const slot = STORY_CAMP_SLOTS[index] ?? {
        pos: { x: 5 + index, y: 8 },
        facing: 180,
      };
      placements[hero.id] = {
        heroId: hero.id,
        position: { ...slot.pos },
        facing: slot.facing,
        stance: "awake",
      };
    });
  } else {
    const watchIdx = pickInitialWatchIndex(heroes);
    // Put the watch hero in slot 0 (north of the campfire), others in sleeping slots around the fire.
    const ordered = [
      ...(heroes[watchIdx] ? [heroes[watchIdx]!] : []),
      ...heroes.filter((_, index) => index !== watchIdx),
    ];

    ordered.forEach((hero, index) => {
      const slot = DEFAULT_CAMP_SLOTS[index] ?? {
        pos: { x: 5 + index, y: 8 },
        facing: 180,
        stance: "awake" as const,
      };
      placements[hero.id] = {
        heroId: hero.id,
        position: { ...slot.pos },
        facing: slot.facing,
        stance: slot.stance,
      };
    });
  }

  return {
    sceneId: "camp-night-clearing",
    title: "Acampamento na Clareira",
    seed,
    map: structuredClone(CAMPFIRE_CLEARING_MAP),
    party: structuredClone(heroes),
    placements,
    partyAlerted: false,
    cueSeq: 0,
    activeCue: null,
    cueHistory: [],
    declarations: [],
    checks: [],
  };
}

export function isCellWalkableInScene(
  state: TableSceneState,
  pos: Position,
  ignoreHeroId?: string,
): boolean {
  if (pos.x < 0 || pos.y < 0 || pos.x >= state.map.width || pos.y >= state.map.height) {
    return false;
  }
  const key = `${pos.x},${pos.y}`;
  if (state.map.walls.includes(key)) return false;
  for (const placement of Object.values(state.placements)) {
    if (placement.heroId === ignoreHeroId) continue;
    if (placement.position.x === pos.x && placement.position.y === pos.y) return false;
  }
  return true;
}

export function moveSceneHero(
  state: TableSceneState,
  heroId: string,
  pos: Position,
): TableSceneState {
  const current = state.placements[heroId];
  if (!current) return state;
  if (current.position.x === pos.x && current.position.y === pos.y) return state;
  if (!isCellWalkableInScene(state, pos, heroId)) return state;

  const facing = facingBetween(current.position, pos);
  return {
    ...state,
    placements: {
      ...state.placements,
      [heroId]: {
        ...current,
        position: { x: pos.x, y: pos.y },
        facing,
        // Moving a sleeping or seated hero naturally stands them up into awake posture
        stance:
          current.stance === "sleeping" || current.stance === "seated"
            ? "awake"
            : current.stance,
      },
    },
  };
}

export function setHeroStance(
  state: TableSceneState,
  heroId: string,
  stance: HeroSceneStance,
): TableSceneState {
  const current = state.placements[heroId];
  if (!current || current.stance === stance) return state;

  const facing =
    stance === "watch"
      ? facingBetween(CAMPFIRE_CELL, current.position)
      : stance === "sleeping" || stance === "seated"
        ? facingBetween(current.position, CAMPFIRE_CELL)
        : current.facing;

  return {
    ...state,
    placements: {
      ...state.placements,
      [heroId]: {
        ...current,
        stance,
        facing,
      },
    },
  };
}

export function getCueEligibleHeroIds(
  state: TableSceneState,
  cue: SceneCueSpec,
  audienceOverride?: CueAudience,
): string[] {
  const audience = audienceOverride ?? cue.defaultAudience;
  const isVisualOnly = cue.kind === "silhouette_pass" || cue.kind === "glint" || cue.kind === "prop_twitch";

  return state.party
    .filter((hero) => {
      const placement = state.placements[hero.id];
      if (!placement) return false;
      // Sleeping characters cannot see visual-only cues (e.g. low-opacity shadow passing).
      if (isVisualOnly && placement.stance === "sleeping") return false;

      switch (audience.kind) {
        case "watch_only":
          return placement.stance === "watch";
        case "awake_only":
          return (
            placement.stance === "watch" ||
            placement.stance === "awake" ||
            placement.stance === "seated"
          );
        case "all":
          return true;
        case "specific_heroes":
          return audience.heroIds.includes(hero.id);
        case "within_radius": {
          if (placement.stance === "sleeping" && isVisualOnly) return false;
          const dist = Math.hypot(
            placement.position.x - cue.origin.x,
            placement.position.y - cue.origin.y,
          );
          return dist <= audience.radiusCells;
        }
      }
    })
    .map((hero) => hero.id);
}

export function fireSceneCue(
  state: TableSceneState,
  cueIdOrSpec: string | SceneCueSpec,
  nowMs: number,
  options?: {
    audience?: CueAudience;
    opacityOverride?: number;
    originOverride?: Position;
  },
): { state: TableSceneState; record: FiredCueRecord | null } {
  const baseSpec = typeof cueIdOrSpec === "string" ? getCampCue(cueIdOrSpec) : cueIdOrSpec;
  if (!baseSpec) return { state, record: null };

  const spec: SceneCueSpec = {
    ...baseSpec,
    origin: options?.originOverride ? { ...options.originOverride } : { ...baseSpec.origin },
    ...(baseSpec.visual
      ? {
          visual: {
            ...baseSpec.visual,
            ...(options?.opacityOverride !== undefined
              ? { opacity: Math.max(0.06, Math.min(0.45, options.opacityOverride)) }
              : {}),
          },
        }
      : {}),
  };

  const nextSeq = state.cueSeq + 1;
  const cueOccurrenceId = `${state.sceneId}:${spec.id}:${nextSeq}`;
  const audience = options?.audience ?? spec.defaultAudience;
  const eligibleHeroIds = getCueEligibleHeroIds(state, spec, audience);

  const broadcast: EphemeralCueBroadcast = {
    cueOccurrenceId,
    firedAt: nowMs,
    kind: spec.kind,
    ...(spec.soundId ? { soundId: spec.soundId } : {}),
    ...(spec.visual ? { visual: structuredClone(spec.visual) } : {}),
    origin: { ...spec.origin },
  };

  const record: FiredCueRecord = {
    cueOccurrenceId,
    cueId: spec.id,
    firedAt: nowMs,
    expiresAt: nowMs + spec.noticeWindowMs,
    audience,
    eligibleHeroIds,
    broadcast,
    spec,
  };

  return {
    state: {
      ...state,
      cueSeq: nextSeq,
      activeCue: record,
      cueHistory: [...state.cueHistory, record],
    },
    record,
  };
}

/**
 * Server-authoritative projection of an ephemeral cue for a specific player's controlled heroes.
 * Returns null if none of the viewer's heroes are in the cue's eligible audience (e.g. sleeping).
 * Strips accessible ambient text unless the viewer explicitly enabled opt-in captions.
 */
export function projectCueForViewer(
  record: FiredCueRecord | null,
  viewerHeroIds: readonly string[],
  options?: { includeAmbientCaptions?: boolean; nowMs?: number; maxReplayAgeMs?: number },
): EphemeralCueBroadcast | null {
  if (!record) return null;
  if (
    options?.nowMs !== undefined &&
    options?.maxReplayAgeMs !== undefined &&
    options.nowMs - record.firedAt > options.maxReplayAgeMs
  ) {
    // No catch-up replay after TTL expires (e.g. page reload / reconnect).
    return null;
  }
  const allowed = viewerHeroIds.some((id) => record.eligibleHeroIds.includes(id));
  if (!allowed) return null;

  return {
    ...record.broadcast,
    ...(options?.includeAmbientCaptions
      ? { accessibleAmbientText: record.spec.accessibleAmbientText }
      : {}),
  };
}

export function declarePerceived(
  state: TableSceneState,
  input: {
    heroId?: string;
    guessedKind?: CueKind;
    clickedPos?: Position;
    source?: "hud_button" | "gm_voice";
  },
  nowMs: number,
): {
  state: TableSceneState;
  matched: boolean;
  declaration?: PerceptionDeclaration;
  message: string;
} {
  const active = state.activeCue;
  if (!active || nowMs > active.expiresAt) {
    return {
      state,
      matched: false,
      message: NEUTRAL_NO_PERCEPTION_MESSAGE,
    };
  }

  const chosenHeroId =
    input.heroId && active.eligibleHeroIds.includes(input.heroId)
      ? input.heroId
      : active.eligibleHeroIds[0];

  if (!chosenHeroId) {
    return {
      state,
      matched: false,
      message: NEUTRAL_NO_PERCEPTION_MESSAGE,
    };
  }

  const existing = state.declarations.find(
    (item) =>
      item.cueOccurrenceId === active.cueOccurrenceId && item.heroId === chosenHeroId,
  );
  if (existing) {
    return {
      state,
      matched: true,
      declaration: existing,
      message: "Percepção já registrada para este acontecimento.",
    };
  }

  const declaration: PerceptionDeclaration = {
    id: `decl:${active.cueOccurrenceId}:${chosenHeroId}`,
    cueOccurrenceId: active.cueOccurrenceId,
    heroId: chosenHeroId,
    declaredAt: nowMs,
    elapsedMs: Math.max(0, nowMs - active.firedAt),
    ...(input.guessedKind ? { guessedKind: input.guessedKind } : {}),
    ...(input.clickedPos ? { clickedPos: { ...input.clickedPos } } : {}),
    source: input.source ?? "hud_button",
  };

  return {
    state: {
      ...state,
      declarations: [...state.declarations, declaration],
    },
    matched: true,
    declaration,
    message: "Percepção declarada. Você pode rolar o teste de perícia agora.",
  };
}

export function resolveScenePerceptionCheck(
  state: TableSceneState,
  input: {
    heroId: string;
    skillId: "listen" | "spot" | "search";
    cueOccurrenceId?: string;
    dcOverride?: number;
  },
  nowMs: number,
): {
  state: TableSceneState;
  check: SceneCheckRecord | null;
  error?: string;
} {
  const occurrenceId = input.cueOccurrenceId ?? state.activeCue?.cueOccurrenceId;
  const record =
    (occurrenceId
      ? state.cueHistory.find((item) => item.cueOccurrenceId === occurrenceId)
      : state.activeCue) ?? null;

  if (!record) {
    return { state, check: null, error: "Nenhum acontecimento ativo para testar." };
  }

  const hero = state.party.find((item) => item.id === input.heroId);
  const placement = state.placements[input.heroId];
  if (!hero || !placement) {
    return { state, check: null, error: "Herói não encontrado na cena." };
  }

  if (placement.stance === "sleeping" && input.skillId === "spot") {
    return {
      state,
      check: null,
      error: `${hero.name} está dormindo e não pode fazer teste de Observar.`,
    };
  }

  const existingCheck = state.checks.find(
    (item) =>
      item.cueOccurrenceId === record.cueOccurrenceId && item.heroId === hero.id,
  );
  if (existingCheck) {
    return { state, check: existingCheck };
  }

  const summary = summarizeBuild(hero);
  const skill = findSkillLine(summary.skills, input.skillId);
  const sheetBonus = skill?.total ?? 0;
  // SRD 3.5 Listen rule: sleeping characters take a -10 penalty on Listen checks.
  const stancePenalty = placement.stance === "sleeping" && input.skillId === "listen" ? -10 : 0;
  const dc = input.dcOverride ?? record.spec.baseDc;

  const rollSeed = hashSeed(state.seed, record.cueOccurrenceId, hero.id);
  const rng = createRng(rollSeed);
  const d20 = rollD20(rng);
  const total = d20 + sheetBonus + stancePenalty;
  const success = total >= dc;

  const check: SceneCheckRecord = {
    id: `chk:${record.cueOccurrenceId}:${hero.id}`,
    cueOccurrenceId: record.cueOccurrenceId,
    heroId: hero.id,
    heroName: hero.name,
    skillId: input.skillId,
    skillName: SKILL_LABELS[input.skillId],
    d20,
    sheetBonus,
    stancePenalty,
    total,
    dc,
    success,
    narrative: success ? record.spec.successNarrative : record.spec.failureNarrative,
    rolledAt: nowMs,
  };

  return {
    state: {
      ...state,
      checks: [...state.checks, check],
    },
    check,
  };
}

export function alertCampParty(state: TableSceneState): TableSceneState {
  const nextPlacements: Record<string, TableHeroPlacement> = {};
  for (const [heroId, placement] of Object.entries(state.placements)) {
    nextPlacements[heroId] =
      placement.stance === "sleeping" || placement.stance === "seated"
        ? {
            ...placement,
            stance: "awake",
            facing: facingBetween(CAMPFIRE_CELL, placement.position),
          }
        : placement;
  }
  return {
    ...state,
    partyAlerted: true,
    placements: nextPlacements,
  };
}

/**
 * Lightweight read-only CombatState used ONLY to render the 3D board during exploration/formation.
 * Contains ONLY the party tokens in their real formation — zero hidden enemies.
 */
export function buildSceneCombatPreview(state: TableSceneState): CombatState {
  const partyCombatants: Combatant[] = state.party.map((hero) => {
    const placement = state.placements[hero.id] ?? {
      heroId: hero.id,
      position: { x: 6, y: 6 },
      facing: 180,
      stance: "awake" as const,
    };
    const combatant = combatantFromBuild(hero, placement.position);
    combatant.facing = placement.facing;
    return combatant;
  });

  return {
    seed: state.seed,
    rngState: state.seed,
    round: 0,
    turnIndex: 0,
    initiative: [],
    combatants: partyCombatants,
    map: state.map,
    log: [],
    status: "active",
    actionLog: [],
    holds: [],
    nextHoldSeq: 1,
  };
}

const AMBUSH_SPAWNS: Position[] = [
  { x: 5, y: 0 },
  { x: 9, y: 0 },
  { x: 12, y: 1 },
  { x: 3, y: 1 },
];

/**
 * Transitions the live 3D camp formation directly into SRD 3.5 combat on the SAME map.
 * - Preserves exact (x, y) positions and facing of every hero.
 * - Heroes still `sleeping` enter combat `prone` (caught off guard around the fire).
 * - Heroes in `watch` or `awake` enter standing and ready.
 */
export function transitionSceneToCombat(
  state: TableSceneState,
  options?: {
    seed?: number;
    monsterTemplateIds?: string[];
    interactiveRolls?: InteractiveRollConfig;
  },
): CombatState {
  const combatSeed = options?.seed ?? hashSeed(state.seed, "ambush-combat");
  const partyCombatants: Combatant[] = state.party.map((hero) => {
    const placement = state.placements[hero.id] ?? {
      heroId: hero.id,
      position: { x: 6, y: 6 },
      facing: 180,
      stance: "awake" as const,
    };
    const combatant = combatantFromBuild(hero, { ...placement.position });
    combatant.facing = placement.facing;
    return combatant;
  });

  const count = Math.max(2, Math.min(4, Math.ceil(state.party.length * 0.75)));
  const templateIds =
    options?.monsterTemplateIds ??
    Array.from({ length: count }, (_, i) => (i % 2 === 0 ? "wolf" : "goblin"));

  const occupied = new Set([
    ...state.map.walls,
    ...partyCombatants.map((c) => `${c.position.x},${c.position.y}`),
  ]);

  const defs = templateIds.map((templateId) => getMonster(templateId));
  const monsterNames = numberedMonsterNames(defs.map((def) => def.name));
  const monsters: Combatant[] = defs.map((def, index) => {
    let pos = AMBUSH_SPAWNS[index % AMBUSH_SPAWNS.length]!;
    if (occupied.has(`${pos.x},${pos.y}`)) {
      for (let x = 1; x < state.map.width - 1; x += 1) {
        if (!occupied.has(`${x},0`)) {
          pos = { x, y: 0 };
          break;
        }
      }
    }
    occupied.add(`${pos.x},${pos.y}`);
    const combatant = makeCombatant({
      id: `camp-ambush-${index + 1}-${def.id}`,
      name: monsterNames[index]!,
      team: "monsters",
      kind: "monster",
      miniId: def.id,
      templateId: def.id,
      hitDiceText: def.hitDice,
      specialQualitiesText: def.specialQualitiesText,
      position: pos,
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
      damageReduction: def.damageReduction,
      damageReductionBypass: def.damageReductionBypass,
      spellResistance: def.spellResistance,
      undead: def.undead,
      construct: def.construct,
      swarm: def.swarm,
      amorphous: def.amorphous,
      allAroundVision: def.allAroundVision,
      critImmune: def.critImmune,
      creatureType: def.type,
      naturalSlots: def.naturalSlots,
      abilitiesSpec: def.abilitiesSpec,
      tacticalProfile: def.tacticalProfile,
      grappleBonus: def.grappleBonus,
      tripStabilityBonus: def.tripStabilityBonus,
      incorporeal: def.incorporeal,
      extraStandardPerRound: def.extraStandardPerRound,
      damageImmunities: def.damageImmunities,
      damageVulnerabilities: def.damageVulnerabilities,
      damageResistances: def.damageResistances,
    });
    combatant.saves = def.saves;
    return combatant;
  });

  const combat = startCombat({
    sleepAllocationVersion: "srd-hd-wake-v2",
    transformationAbilityVersion: "srd-ex-trigger-v1",
    seed: combatSeed,
    party: partyCombatants,
    monsters,
    map: state.map,
    ...(options?.interactiveRolls ? { interactiveRolls: options.interactiveRolls } : {}),
  });

  // Preserve exact formation facing & apply prone to heroes caught sleeping!
  for (const combatant of combat.combatants) {
    if (combatant.team !== "party") continue;
    const placement = state.placements[combatant.id];
    if (!placement) continue;
    combatant.facing = placement.facing;
    if (placement.stance === "sleeping") {
      addCondition(combatant, "prone");
    }
  }

  return combat;
}
