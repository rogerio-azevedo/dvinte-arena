import { summarizeBuild } from "@/lib/game/build-character";
import { mergeProgress, partyXpGain, MAX_PARTY_SIZE } from "@/lib/game/progression";
import { validateCombatHolds } from "@/lib/rules/combat/maneuvers";
import type { AnimalCompanionRecord } from "@/lib/rules/companions";
import type { InteractiveRollConfig } from "@/lib/rules/interactive-rolls";
import { validateCombatantFlightState } from "@/lib/rules/flight";
import { validateTerrainLayout } from "@/lib/rules/terrain";
import type { CharacterBuild, CombatState, Condition, HeroVitals } from "@/lib/rules/types";
import { rollLoot } from "@/lib/game/loot";
import { DEFAULT_CAMPAIGN_SETTINGS, parseCampaignSettings } from "./adaptive";
import { createCampaignCampState, parseCampaignCampState, parseCampPlacements, type CampaignCampState } from "./camp";
import {
  getActiveStoryCompanionsForParty,
  parseCompanionSources,
  parseStoryCompanions,
  syncStoryCompanionsFromCombat,
} from "./companions";
import { buildCampaignChapterCombat, isSavedAdaptivePlan } from "./encounter";
import { parseExplorationState } from "./exploration/parse";
import { buildPilotRoster, defaultPilotParty, isValidCampaignHero } from "./party";
import {
  finishJourney, hasJourneyProgress, journeyProgress, latestJourney, openJourneyChapter,
  parseJourneys, retryJourneyEncounter, startJourneyEncounter, updateJourneyCombat,
} from "./journey";
import {
  createCampaignEncounterVision,
  parseSessionVisionState,
  syncCampaignCombatVision,
  toggleCampaignHeroLight,
  type HeroLightItemId,
} from "./vision";
import { parsePostCombatState } from "./post-combat";
import {
  CAMPAIGN_SAVE_VERSION,
  CAMPAIGN_STORAGE_KEY,
  type CampaignCheckpoint,
  type CampaignPhase,
  type CampaignRewardLedgerEntry,
  type CampaignSaveLoadResult,
  type CampaignSaveV1,
  type CampaignSettings,
} from "./types";
import { CAMPAIGN_VALDORIA, FIRST_CHAPTER_ID, getCampaignChapter, canAccessChapter } from "./valdoria";

const VALID_PHASES: ReadonlySet<CampaignPhase> = new Set([
  "overview",
  "prologue",
  "chapter_intro",
  "chapter_scene",
  "combat",
  "chapter_complete",
]);

const KNOWN_CHAPTER_IDS = new Set(CAMPAIGN_VALDORIA.chapters.map((chapter) => chapter.id));

function nowIso(timestamp?: string): string {
  return timestamp ?? new Date().toISOString();
}

function cloneBuild(build: CharacterBuild): CharacterBuild {
  const cloned = structuredClone(build);
  return {
    ...cloned,
    bag: cloned.bag ? [...cloned.bag] : [],
  };
}

function cloneParty(party: CharacterBuild[]): CharacterBuild[] {
  return party.slice(0, MAX_PARTY_SIZE).map(cloneBuild);
}

function isValidCombatState(candidate: unknown): candidate is CombatState {
  if (!candidate || typeof candidate !== "object") return false;
  const c = candidate as Partial<CombatState>;
  const validRules =
    c.rulesVersion === undefined ||
    c.rulesVersion === "legacy-v1" ||
    c.rulesVersion === "tactics-v2" ||
    c.rulesVersion === "checks-v3";
  if (!validRules) return false;
  if (
    typeof c.seed !== "number" ||
    typeof c.rngState !== "number" ||
    typeof c.round !== "number" ||
    typeof c.turnIndex !== "number" ||
    !Array.isArray(c.initiative) ||
    !Array.isArray(c.combatants) ||
    c.combatants.length === 0 ||
    !c.map ||
    typeof c.map.width !== "number" ||
    typeof c.map.height !== "number" ||
    !Array.isArray(c.log) ||
    !(c.status === "active" || c.status === "party_won" || c.status === "party_lost")
  ) {
    return false;
  }
  if (validateTerrainLayout(c.map).length > 0) return false;
  if (validateCombatantFlightState({ map: c.map, combatants: c.combatants }).length > 0) return false;
  return validateCombatHolds(c).length === 0;
}

function isValidRewardEntry(candidate: unknown): candidate is CampaignRewardLedgerEntry {
  if (!candidate || typeof candidate !== "object") return false;
  const entry = candidate as Partial<CampaignRewardLedgerEntry>;
  return (
    typeof entry.chapterId === "string" &&
    KNOWN_CHAPTER_IDS.has(entry.chapterId) &&
    typeof entry.grantedAt === "string" &&
    typeof entry.storyXpEach === "number" &&
    entry.storyXpEach >= 0 &&
    typeof entry.milestoneTitle === "string" &&
    Array.isArray(entry.clueItems) &&
    entry.clueItems.every((item) => typeof item === "string")
  );
}

const ALLOWED_OUT_OF_COMBAT_CONDITIONS: ReadonlySet<Condition> = new Set([
  "disabled",
  "staggered",
  "helpless",
  "dying",
  "stable",
  "unconscious",
  "blinded",
  "deafened",
  "diseased",
  "confused",
  "fatigued",
  "exhausted",
  "shaken",
  "paralyzed",
  "petrified",
  "entangled",
]);

function parsePartyVitals(
  raw: unknown,
  party: readonly CharacterBuild[],
): Record<string, HeroVitals> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const maxByHero = new Map(party.map((hero) => [hero.id, summarizeBuild(hero).hp]));
  const output: Record<string, HeroVitals> = {};
  for (const [heroId, entry] of Object.entries(raw as Record<string, unknown>)) {
    const maxHp = maxByHero.get(heroId);
    if (maxHp === undefined || !entry || typeof entry !== "object" || Array.isArray(entry)) {
      continue;
    }
    const candidate = entry as Partial<HeroVitals>;
    if (typeof candidate.currentHp !== "number" || !Number.isFinite(candidate.currentHp)) {
      continue;
    }
    const currentHp = Math.min(maxHp, Math.max(-9, Math.floor(candidate.currentHp)));
    const conditions = Array.isArray(candidate.conditions)
      ? [
          ...new Set(
            candidate.conditions.filter(
              (cond): cond is Condition =>
                typeof cond === "string" && ALLOWED_OUT_OF_COMBAT_CONDITIONS.has(cond as Condition),
            ),
          ),
        ]
      : [];
    const nonlethalDamage =
      typeof candidate.nonlethalDamage === "number" && Number.isFinite(candidate.nonlethalDamage)
        ? Math.max(0, Math.floor(candidate.nonlethalDamage))
        : 0;
    const negativeLevels =
      typeof candidate.negativeLevels === "number" && Number.isFinite(candidate.negativeLevels)
        ? Math.max(0, Math.floor(candidate.negativeLevels))
        : 0;
    output[heroId] = {
      currentHp,
      maxHpSnapshot: maxHp,
      ...(nonlethalDamage > 0 ? { nonlethalDamage } : {}),
      ...(negativeLevels > 0 ? { negativeLevels } : {}),
      conditions,
      updatedAt: typeof candidate.updatedAt === "string" ? candidate.updatedAt : nowIso(),
    };
  }
  return Object.keys(output).length > 0 ? output : undefined;
}

function isValidCheckpoint(candidate: unknown): candidate is CampaignCheckpoint {
  if (!candidate || typeof candidate !== "object") return false;
  const cp = candidate as Partial<CampaignCheckpoint>;
  return (
    typeof cp.chapterId === "string" &&
    KNOWN_CHAPTER_IDS.has(cp.chapterId) &&
    typeof cp.attempt === "number" &&
    cp.attempt >= 1 &&
    typeof cp.savedAt === "string" &&
    Array.isArray(cp.partySnapshot) &&
    cp.partySnapshot.length > 0 &&
    cp.partySnapshot.every(isValidCampaignHero)
  );
}

export function createInitialCampaignSave(
  party: CharacterBuild[] = defaultPilotParty(),
  timestamp?: string,
): CampaignSaveV1 {
  const safeParty = party.length > 0 ? cloneParty(party) : defaultPilotParty();
  return {
    schemaVersion: CAMPAIGN_SAVE_VERSION,
    mode: "local-pilot",
    campaignId: "valdoria",
    revision: 1,
    updatedAt: nowIso(timestamp),
    phase: "overview",
    activeChapterId: FIRST_CHAPTER_ID,
    prologueCompleted: false,
    party: safeParty,
    completedChapterIds: [],
    claimedRewards: {},
    checkpoint: null,
    activeCombat: null,
    chapterAttempts: {},
    lastEncounterSummary: null,
  };
}

export function parseCampaignSave(
  raw: unknown,
  fallbackParty: CharacterBuild[] = defaultPilotParty(),
): CampaignSaveLoadResult {
  if (raw === null || raw === undefined || raw === "") {
    return { save: createInitialCampaignSave(fallbackParty), source: "fresh" };
  }

  let parsed: unknown = raw;
  if (typeof raw === "string") {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return {
        save: createInitialCampaignSave(fallbackParty),
        source: "recovered",
        warning: "Save local da campanha estava corrompido e foi reiniciado com segurança.",
      };
    }
  }

  if (!parsed || typeof parsed !== "object") {
    return {
      save: createInitialCampaignSave(fallbackParty),
      source: "recovered",
      warning: "Formato inválido no save local da campanha; estado inicial restaurado.",
    };
  }

  const data = parsed as Partial<CampaignSaveV1>;
  if (
    data.schemaVersion !== CAMPAIGN_SAVE_VERSION ||
    data.campaignId !== "valdoria" ||
    data.mode !== "local-pilot"
  ) {
    return {
      save: createInitialCampaignSave(fallbackParty),
      source: "recovered",
      warning: "Versão de save local incompatível com o piloto atual; progresso reiniciado.",
    };
  }

  const party =
    Array.isArray(data.party) && data.party.length > 0
      ? data.party.filter(isValidCampaignHero).slice(0, MAX_PARTY_SIZE)
      : [];
  const safeParty = party.length > 0 ? cloneParty(party) : cloneParty(fallbackParty);

  let activeChapterId =
    typeof data.activeChapterId === "string" && KNOWN_CHAPTER_IDS.has(data.activeChapterId)
      ? data.activeChapterId
      : FIRST_CHAPTER_ID;

  const completedChapterIds = Array.isArray(data.completedChapterIds)
    ? [...new Set(data.completedChapterIds.filter((id): id is string => typeof id === "string" && KNOWN_CHAPTER_IDS.has(id)))]
    : [];

  const claimedRewards: Record<string, CampaignRewardLedgerEntry> = {};
  if (data.claimedRewards && typeof data.claimedRewards === "object") {
    for (const [key, entry] of Object.entries(data.claimedRewards)) {
      if (KNOWN_CHAPTER_IDS.has(key) && isValidRewardEntry(entry) && entry.chapterId === key) {
        claimedRewards[key] = { ...entry, clueItems: [...entry.clueItems] };
      }
    }
  }

  let checkpoint = isValidCheckpoint(data.checkpoint)
    ? (() => {
        const cpParty = cloneParty(data.checkpoint.partySnapshot);
        const cpCompanions = parseStoryCompanions(data.checkpoint.companionsSnapshot, cpParty);
        return {
          ...data.checkpoint,
          partySnapshot: cpParty,
          ...(cpCompanions ? { companionsSnapshot: cpCompanions } : { companionsSnapshot: undefined }),
          ...(data.checkpoint.plan !== undefined && !isSavedAdaptivePlan(data.checkpoint.plan) ? { plan: undefined } : {}),
        };
      })()
    : null;

  let activeCombat = isValidCombatState(data.activeCombat) ? data.activeCombat : null;
  let activeCombatVision = activeCombat
    ? parseSessionVisionState(data.activeCombatVision, activeCombat.map)
    : null;

  const chapterAttempts: Record<string, number> = {};
  if (data.chapterAttempts && typeof data.chapterAttempts === "object") {
    for (const [key, value] of Object.entries(data.chapterAttempts)) {
      if (KNOWN_CHAPTER_IDS.has(key) && typeof value === "number" && Number.isFinite(value) && value >= 0) {
        chapterAttempts[key] = Math.floor(value);
      }
    }
  }

  let phase: CampaignPhase =
    typeof data.phase === "string" && VALID_PHASES.has(data.phase as CampaignPhase)
      ? (data.phase as CampaignPhase)
      : "overview";

  const journeys = parseJourneys(data.journeys);
  const exploration = parseExplorationState(data.exploration);
  const partyVitals = parsePartyVitals(data.partyVitals, safeParty);
  const companions = parseStoryCompanions(data.companions, safeParty) ?? undefined;
  const companionSources =
    parseCompanionSources(
      data.companionSources,
      new Set(safeParty.map((hero) => hero.id)),
    ) ?? undefined;
  let activeCamp: CampaignCampState | null = null;
  let warning: string | undefined;
  const activeChapter = getCampaignChapter(activeChapterId);
  if (activeChapter?.journey) {
    const progress = journeys?.[activeChapterId];
    const stage = activeChapter.journey.stages.find((item) => item.id === progress?.stageId);
    if (!progress || !stage || !canAccessChapter(activeChapter, completedChapterIds)) {
      activeChapterId = FIRST_CHAPTER_ID;
      phase = "overview";
      activeCombat = null;
      checkpoint = null;
      warning = "O capítulo encadeado não pôde ser restaurado; progresso anterior preservado.";
    } else {
      const isFightStage = stage.kind === "encounter" || stage.kind === "camp";
      const validCombat = isFightStage && checkpoint?.stageId === stage.id &&
        checkpoint?.encounterId === stage.encounter.id && checkpoint?.chapterId === activeChapterId &&
        activeCombat && activeCombat.combatants.some((unit) => unit.team === "monsters" && unit.id.startsWith(stage.encounter.id + "-enemy-"));
      if (!validCombat) {
        activeCombat = null;
        activeCombatVision = null;
        checkpoint = null;
        if (phase === "combat") {
          phase = "chapter_scene";
          warning = "Combate não pôde ser restaurado; retomando o encontro atual.";
        }
        if (isFightStage && progress.rewards[stage.encounter.id]) {
          progress.stageId = stage.nextStageId;
          progress.completedStageIds = [...new Set([...progress.completedStageIds, stage.id])];
          phase = "chapter_scene";
        }
      } else if (isFightStage && stage.encounter.vision?.enabled && activeCombat) {
        if (stage.kind === "camp" && checkpoint?.campSnapshot) {
          const validPlacements = parseCampPlacements(
            checkpoint.campSnapshot.placements,
            checkpoint.partySnapshot,
            stage.encounter.map,
          );
          if (!validPlacements || typeof checkpoint.campSnapshot.partyAlerted !== "boolean") {
            checkpoint = { ...checkpoint, campSnapshot: undefined };
          }
        }
        activeCombatVision = activeCombatVision
          ? syncCampaignCombatVision(activeCombatVision, activeCombat)
          : createCampaignEncounterVision(stage.encounter, activeCombat);
      }
      if (phase === "chapter_intro") phase = "chapter_scene";
      const finalStage = activeChapter.journey.stages.find((item) => item.id === progress.stageId);
      if (phase === "chapter_scene" && finalStage?.kind === "camp" && !progress.completed) {
        activeCamp =
          parseCampaignCampState(data.activeCamp, finalStage, safeParty) ??
          createCampaignCampState(
            finalStage,
            safeParty,
            (progress.encounterAttempts[finalStage.encounter.id] ?? 0) + 1,
          );
      }
    }
  } else if (phase === "chapter_scene") {
    phase = "overview";
  }
  if (phase === "combat" && !activeCombat) {
    phase = "chapter_intro";
    warning = "Combate em andamento não pôde ser restaurado; retomando a entrada do Capítulo 1.";
  }
  if (phase === "chapter_complete" && !completedChapterIds.includes(activeChapterId)) {
    phase = "overview";
  }

  const lastEncounterSummary =
    data.lastEncounterSummary &&
    typeof data.lastEncounterSummary === "object" &&
    typeof data.lastEncounterSummary.chapterId === "string" &&
    KNOWN_CHAPTER_IDS.has(data.lastEncounterSummary.chapterId) &&
    (data.lastEncounterSummary.status === "party_won" ||
      data.lastEncounterSummary.status === "party_lost") &&
    typeof data.lastEncounterSummary.rounds === "number" &&
    Array.isArray(data.lastEncounterSummary.defeatedEnemies) &&
    typeof data.lastEncounterSummary.rewardNewlyGranted === "boolean"
      ? {
          ...data.lastEncounterSummary,
          defeatedEnemies: data.lastEncounterSummary.defeatedEnemies.filter(
            (name): name is string => typeof name === "string",
          ),
        }
      : null;

  const postCombat =
    activeCombat && activeCombat.status === "party_won"
      ? parsePostCombatState(data.postCombat)
      : null;

  return {
    save: {
      schemaVersion: CAMPAIGN_SAVE_VERSION,
      mode: "local-pilot",
      campaignId: "valdoria",
      revision: typeof data.revision === "number" && data.revision >= 1 ? Math.floor(data.revision) : 1,
      updatedAt: typeof data.updatedAt === "string" ? data.updatedAt : nowIso(),
      phase,
      activeChapterId,
      prologueCompleted: Boolean(data.prologueCompleted),
      party: safeParty,
      completedChapterIds,
      claimedRewards,
      ...(journeys ? { journeys } : {}),
      ...(exploration ? { exploration } : {}),
      ...(partyVitals ? { partyVitals } : {}),
      ...(companions ? { companions } : {}),
      ...(companionSources ? { companionSources } : {}),
      ...(parseCampaignSettings(data.settings) ? { settings: parseCampaignSettings(data.settings) } : {}),
      ...(data.setupStarted === true ? { setupStarted: true as const } : {}),
      checkpoint,
      activeCombat,
      ...(activeCamp ? { activeCamp } : {}),
      ...(activeCombat && activeCombatVision ? { activeCombatVision } : {}),
      ...(postCombat ? { postCombat } : {}),
      chapterAttempts,
      lastEncounterSummary,
    },
    source: warning ? "recovered" : "restored",
    warning,
  };
}

function bump(save: CampaignSaveV1, patch: Partial<CampaignSaveV1>, timestamp?: string): CampaignSaveV1 {
  return {
    ...save,
    ...patch,
    revision: save.revision + 1,
    updatedAt: nowIso(timestamp),
  };
}

export function campaignSetupLocked(save: CampaignSaveV1): boolean {
  return Boolean(save.setupStarted) || save.prologueCompleted || save.phase !== "overview" || Boolean(save.checkpoint) || Object.values(save.chapterAttempts).some(n => n > 0) || hasJourneyProgress(save);
}
export function configureCampaign(save: CampaignSaveV1, input: CampaignSettings, timestamp?: string): CampaignSaveV1 {
  const settings = parseCampaignSettings(input);
  if (!settings || campaignSetupLocked(save)) return save;
  const oldLevel = save.settings?.startingLevel ?? 1;
  const presets = new Map(buildPilotRoster(settings.startingLevel).map(hero => [hero.id, hero]));
  const party = oldLevel === settings.startingLevel ? save.party : save.party.map(hero => presets.get(hero.id) ?? hero);
  if (!party.every(isValidCampaignHero)) throw new Error("Não foi possível gerar fichas válidas no nível selecionado.");
  return bump(save,{settings,party:cloneParty(party)},timestamp);
}
export function prepareNewCampaign(save: CampaignSaveV1): CampaignSaveV1 {
  return save.settings || campaignSetupLocked(save) ? save : configureCampaign(save,DEFAULT_CAMPAIGN_SETTINGS);
}
export function setCampaignParty(
  save: CampaignSaveV1,
  party: CharacterBuild[],
  timestamp?: string,
  companionState?: {
    companions?: AnimalCompanionRecord[];
    companionSources?: Record<string, string>;
  },
): CampaignSaveV1 {
  if (hasJourneyProgress(save) || (save.settings && campaignSetupLocked(save))) return save;
  const valid = party.filter(isValidCampaignHero).slice(0, MAX_PARTY_SIZE);
  if (valid.length === 0) return save;
  const clonedParty = cloneParty(valid);
  const validIds = new Set(clonedParty.map((hero) => hero.id));
  const nextCompanions = companionState
    ? parseStoryCompanions(companionState.companions, clonedParty) ?? undefined
    : parseStoryCompanions(save.companions, clonedParty) ?? undefined;
  const nextSources = companionState
    ? parseCompanionSources(companionState.companionSources, validIds) ?? undefined
    : parseCompanionSources(save.companionSources, validIds) ?? undefined;
  return bump(
    save,
    {
      party: clonedParty,
      companions: nextCompanions,
      companionSources: nextSources,
    },
    timestamp,
  );
}

export function beginPrologue(save: CampaignSaveV1, timestamp?: string): CampaignSaveV1 {
  if (hasJourneyProgress(save) || (save.settings && save.checkpoint)) return save;
  return bump(
    save,
    {
      phase: "prologue",
      ...(save.settings ? { setupStarted: true as const } : {}),
      activeChapterId: FIRST_CHAPTER_ID,
    },
    timestamp,
  );
}

export function completePrologue(save: CampaignSaveV1, timestamp?: string): CampaignSaveV1 {
  if (hasJourneyProgress(save)) return save;
  return bump(
    save,
    {
      prologueCompleted: true,
      phase: "chapter_intro",
      activeChapterId: FIRST_CHAPTER_ID,
    },
    timestamp,
  );
}

function hasPendingTrapRoll(save: CampaignSaveV1): boolean {
  return Boolean(save.exploration?.pendingTrapRolls?.some((r) => r.status === "pending"));
}

export function openChapterIntro(
  save: CampaignSaveV1,
  chapterId = FIRST_CHAPTER_ID,
  timestamp?: string,
): CampaignSaveV1 {
  if (hasPendingTrapRoll(save)) return save;
  const chapter = getCampaignChapter(chapterId);
  if (!chapter || !canAccessChapter(chapter, save.completedChapterIds)) return save;
  if (chapter.journey) return openJourneyChapter(save, chapter, timestamp);
  if (hasJourneyProgress(save) || (save.settings && save.completedChapterIds.includes(chapter.id))) return save;
  if (save.settings && save.checkpoint?.chapterId === chapter.id && save.activeCombat) return bump(save,{phase:"combat"},timestamp);
  return bump(
    save,
    {
      activeChapterId: chapter!.id,
      phase: "chapter_intro",
      ...(save.settings ? { setupStarted: true as const } : {}),
    },
    timestamp,
  );
}

export function startChapterCombat(
  save: CampaignSaveV1,
  chapterId = save.activeChapterId,
  timestamp?: string,
  interactiveRolls?: InteractiveRollConfig,
): CampaignSaveV1 {
  if (hasPendingTrapRoll(save)) {
    throw new Error("Resolva as rolagens pendentes de armadilha antes de iniciar o combate.");
  }
  const chapter = getCampaignChapter(chapterId);
  if (!chapter || !canAccessChapter(chapter, save.completedChapterIds)) {
    throw new Error(`Capítulo ${chapterId} está bloqueado neste piloto.`);
  }
  if (chapter.journey) {
    if (save.activeChapterId !== chapter.id) throw new Error("Abra primeiro o capítulo.");
    return startJourneyEncounter(save, timestamp, interactiveRolls);
  }
  if (hasJourneyProgress(save) || (save.settings && (save.completedChapterIds.includes(chapterId) || save.phase === "combat"))) return save;
  if (save.settings && save.checkpoint?.chapterId === chapterId && save.activeCombat) return bump(save,{phase:"combat"},timestamp);
  const safeParty = save.party.length > 0 ? cloneParty(save.party) : defaultPilotParty();
  const attempt = (save.chapterAttempts[chapter!.id] ?? 0) + 1;
  const activeCompanions = getActiveStoryCompanionsForParty(save.companions, safeParty);
  const { combat, plan } = buildCampaignChapterCombat({
    chapter: chapter!,
    party: safeParty,
    partyVitals: save.partyVitals,
    companions: activeCompanions,
    attempt,
    settings: save.settings,
    ...(interactiveRolls ? { interactiveRolls } : {}),
  });
  const savedAt = nowIso(timestamp);

  return bump(
    save,
    {
      activeChapterId: chapter!.id,
      prologueCompleted: true,
      phase: "combat",
      ...(save.settings ? { setupStarted: true as const } : {}),
      party: safeParty,
      checkpoint: {
        chapterId: chapter!.id,
        partySnapshot: cloneParty(safeParty),
        ...(save.partyVitals ? { partyVitalsSnapshot: structuredClone(save.partyVitals) } : {}),
        ...(save.companions ? { companionsSnapshot: structuredClone(save.companions) } : {}),
        ...(save.settings ? { plan } : {}),
        attempt,
        savedAt,
      },
      activeCombat: combat,
      chapterAttempts: {
        ...save.chapterAttempts,
        [chapter!.id]: attempt,
      },
      lastEncounterSummary: null,
    },
    savedAt,
  );
}

/**
 * Registra conclusão vitoriosa de forma estritamente idempotente:
 * a recompensa de marco da campanha só é concedida uma única vez por capítulo.
 */
export function recordChapterVictory(
  save: CampaignSaveV1,
  chapterId: string,
  combat: CombatState,
  timestamp?: string,
): CampaignSaveV1 {
  if (combat.status !== "party_won") return save;
  const chapter = getCampaignChapter(chapterId);
  if (chapter?.journey) return updateJourneyCombat(save, combat, timestamp);
  if (hasJourneyProgress(save)) return save;
  if (!chapter?.encounter) return save;

  const alreadyClaimed = Boolean(save.claimedRewards[chapterId]);
  const actualXp = save.settings && !alreadyClaimed ? partyXpGain(save.party.map(h=>h.level), combat.combatants.filter(c=>c.team==="monsters").map(c=>c.cr)) : undefined;
  const rewardedParty = actualXp === undefined ? save.party : save.party.map((hero,index)=>mergeProgress(hero, actualXp, rollLoot({build:hero,stage:1,seed:combat.seed,index}),combat.combatants.find(c=>c.id===hero.id)?.usedItems??[]));
  const completedChapterIds = save.completedChapterIds.includes(chapterId)
    ? save.completedChapterIds
    : [...save.completedChapterIds, chapterId];

  const claimedRewards: Record<string, CampaignRewardLedgerEntry> = alreadyClaimed
    ? save.claimedRewards
    : {
        ...save.claimedRewards,
        [chapterId]: {
          chapterId,
          grantedAt: nowIso(timestamp),
          storyXpEach: chapter.encounter.pilotRewards.storyXpEach,
          ...(actualXp !== undefined ? { appliedXpEach: actualXp } : {}),
          milestoneTitle: chapter.encounter.pilotRewards.milestoneTitle,
          clueItems: [...chapter.encounter.pilotRewards.clueItems],
        },
      };

  const defeatedEnemies = combat.combatants
    .filter((c) => c.team === "monsters")
    .map((m) => m.name);
  const syncedCompanions = syncStoryCompanionsFromCombat(
    save.companions,
    rewardedParty,
    combat,
    timestamp,
  );

  return bump(
    save,
    {
      activeCombat: combat,
      completedChapterIds,
      claimedRewards,
      party: rewardedParty,
      ...(syncedCompanions !== undefined ? { companions: syncedCompanions } : {}),
      lastEncounterSummary: {
        chapterId,
        status: "party_won",
        rounds: combat.round,
        defeatedEnemies,
        rewardNewlyGranted: !alreadyClaimed,
      },
    },
    timestamp,
  );
}

export function updateActiveCombat(
  save: CampaignSaveV1,
  combat: CombatState,
  timestamp?: string,
): CampaignSaveV1 {
  if (journeyProgress(save)) return updateJourneyCombat(save, combat, timestamp);
  if (save.settings && (save.phase !== "combat" || save.activeCombat?.status !== "active" || save.activeCombat.seed !== combat.seed)) return save;
  if (combat.status === "party_won") {
    if (
      save.activeCombat?.status === "party_won" &&
      save.lastEncounterSummary?.chapterId === save.activeChapterId &&
      save.lastEncounterSummary.status === "party_won"
    ) {
      return save;
    }
    return recordChapterVictory(save, save.activeChapterId, combat, timestamp);
  }
  if (combat.status === "party_lost") {
    const defeatedEnemies = combat.combatants
      .filter((c) => c.team === "monsters" && (c.hp <= 0 || c.conditions.includes("dead")))
      .map((m) => m.name);
    return bump(
      save,
      {
        activeCombat: combat,
        lastEncounterSummary: {
          chapterId: save.activeChapterId,
          status: "party_lost",
          rounds: combat.round,
          defeatedEnemies,
          rewardNewlyGranted: false,
        },
      },
      timestamp,
    );
  }
  return bump(save, { activeCombat: combat }, timestamp);
}

export function finishChapterScreen(save: CampaignSaveV1, timestamp?: string): CampaignSaveV1 {
  if (hasPendingTrapRoll(save)) return save;
  if (journeyProgress(save)) return finishJourney(save, timestamp);
  if (!save.completedChapterIds.includes(save.activeChapterId)) {
    return save;
  }
  // Final de capítulo não é, por si só, um descanso de 8 horas. Preservar vitais.
  return bump(
    save,
    {
      phase: "chapter_complete",
      postCombat: null,
      },
    timestamp,
  );
}

/**
 * Reinicia a partir do checkpoint do capítulo (usado após derrota ou repetição),
 * restaurando a party do checkpoint sem conceder nem duplicar recompensas.
 */
export function restartChapterFromCheckpoint(
  save: CampaignSaveV1,
  timestamp?: string,
  interactiveRolls?: InteractiveRollConfig,
): CampaignSaveV1 {
  if (journeyProgress(save)) return retryJourneyEncounter(save, timestamp, interactiveRolls);
  if (hasJourneyProgress(save)) return save;
  const chapterId = save.checkpoint?.chapterId ?? save.activeChapterId;
  const chapter = getCampaignChapter(chapterId);
  if (!chapter || !canAccessChapter(chapter, save.completedChapterIds)) return save;
  if (save.settings && save.completedChapterIds.includes(chapterId)) return save;
  const restoredParty = save.checkpoint?.partySnapshot
    ? cloneParty(save.checkpoint.partySnapshot)
    : cloneParty(save.party);
  const restoredVitals = save.checkpoint?.partyVitalsSnapshot
    ? structuredClone(save.checkpoint.partyVitalsSnapshot)
    : save.partyVitals;
  // Em derrota, restaura o snapshot do checkpoint; em replay pós-vitória, preserva estado atual sem ressuscitar mortos.
  const isPostVictoryReplay = save.completedChapterIds.includes(chapterId);
  const restoredCompanions = isPostVictoryReplay
    ? (save.companions ? structuredClone(save.companions) : undefined)
    : save.checkpoint?.companionsSnapshot !== undefined
      ? structuredClone(save.checkpoint.companionsSnapshot)
      : save.companions
        ? structuredClone(save.companions)
        : undefined;
  const nextAttempt = (save.chapterAttempts[chapter!.id] ?? 0) + 1;
  const { combat, plan } = buildCampaignChapterCombat({
    chapter: chapter!,
    party: restoredParty,
    partyVitals: restoredVitals,
    companions: getActiveStoryCompanionsForParty(restoredCompanions, restoredParty),
    attempt: nextAttempt,
    settings: save.settings,
    planOverride: save.settings ? save.checkpoint?.plan : undefined,
    ...(interactiveRolls ? { interactiveRolls } : {}),
  });
  const savedAt = nowIso(timestamp);

  return bump(
    save,
    {
      activeChapterId: chapter!.id,
      phase: "combat",
      party: restoredParty,
      ...(restoredVitals ? { partyVitals: restoredVitals } : {}),
      ...(restoredCompanions !== undefined ? { companions: restoredCompanions } : {}),
      checkpoint: {
        chapterId: chapter!.id,
        partySnapshot: cloneParty(restoredParty),
        ...(restoredVitals ? { partyVitalsSnapshot: structuredClone(restoredVitals) } : {}),
        ...(restoredCompanions !== undefined
          ? { companionsSnapshot: structuredClone(restoredCompanions) }
          : {}),
        ...(save.settings ? { plan } : {}),
        attempt: nextAttempt,
        savedAt,
      },
      activeCombat: combat,
      chapterAttempts: {
        ...save.chapterAttempts,
        [chapter!.id]: nextAttempt,
      },
      lastEncounterSummary: null,
    },
    savedAt,
  );
}

export function toggleActiveCombatHeroLight(
  save: CampaignSaveV1,
  heroId: string,
  itemId: HeroLightItemId,
  active: boolean,
  timestamp?: string,
): CampaignSaveV1 {
  const canToggleDuringPostCombat = Boolean(
    save.activeCombat?.status === "party_won" && save.postCombat?.active,
  );
  if (
    save.phase !== "combat" ||
    !save.activeCombat ||
    (save.activeCombat.status !== "active" && !canToggleDuringPostCombat)
  ) {
    throw new Error("Iluminação só pode ser alterada durante um combate ou exploração pós-combate.");
  }
  const hero = save.party.find((h) => h.id === heroId);
  if (!hero) throw new Error("Herói não encontrado no grupo.");
  const nextVision = toggleCampaignHeroLight({
    vision: save.activeCombatVision,
    combat: save.activeCombat,
    hero,
    itemId,
    active,
  });
  return bump(save, { activeCombatVision: nextVision }, timestamp);
}

export function returnToCampaignOverview(save: CampaignSaveV1, timestamp?: string): CampaignSaveV1 {
  return bump(save, { phase: "overview" }, timestamp);
}

export function resumeCampaignProgress(save: CampaignSaveV1, timestamp?: string): CampaignSaveV1 {
  const latest = latestJourney(save);
  if (latest) {
    const chapter = getCampaignChapter(latest.chapterId);
    if (chapter && canAccessChapter(chapter, save.completedChapterIds)) return openJourneyChapter(save, chapter, timestamp);
  }
  if (save.activeCombat && (save.activeCombat.status === "active" || (save.settings && save.activeCombat.status === "party_lost"))) {
    return bump(save, { phase: "combat" }, timestamp);
  }
  if (save.completedChapterIds.includes(FIRST_CHAPTER_ID)) {
    return bump(save, { phase: "chapter_complete", activeChapterId: FIRST_CHAPTER_ID }, timestamp);
  }
  if (!save.prologueCompleted) {
    return beginPrologue(save, timestamp);
  }
  return openChapterIntro(save, FIRST_CHAPTER_ID, timestamp);
}

export function loadCampaignSaveFromStorage(
  storage: Pick<Storage, "getItem"> | null | undefined,
): CampaignSaveLoadResult {
  if (!storage) {
    return { save: createInitialCampaignSave(), source: "fresh" };
  }
  try {
    const raw = storage.getItem(CAMPAIGN_STORAGE_KEY);
    return parseCampaignSave(raw);
  } catch {
    return {
      save: createInitialCampaignSave(),
      source: "recovered",
      warning: "Não foi possível ler o armazenamento local; iniciando piloto limpo.",
    };
  }
}

export function persistCampaignSaveToStorage(
  storage: Pick<Storage, "setItem"> | null | undefined,
  save: CampaignSaveV1,
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(CAMPAIGN_STORAGE_KEY, JSON.stringify(save));
    return true;
  } catch {
    return false;
  }
}

export function clearCampaignSaveFromStorage(
  storage: Pick<Storage, "removeItem"> | null | undefined,
): void {
  if (!storage) return;
  try {
    storage.removeItem(CAMPAIGN_STORAGE_KEY);
  } catch {
    // Ignora falha de storage em modo restrito.
  }
}

const CAMPAIGN_STORE_EVENT = "dvinte-campaign-pilot-change";
const SERVER_SNAPSHOT: CampaignSaveLoadResult = {
  save: createInitialCampaignSave(undefined, "2026-01-01T00:00:00.000Z"),
  source: "fresh",
};

/** Each mounted story session owns its key and cache. Legacy exports remain for
 * older integrations and tests; selection never rewrites the legacy key. */
export function createCampaignStore(key: string) {
  let cachedRaw: string | null | undefined;
  let cachedSnapshot: CampaignSaveLoadResult = SERVER_SNAPSHOT;
  let failedRaw: string | null | undefined;
  let pending = false;
  const eventName = CAMPAIGN_STORE_EVENT + ":" + key;
  function emit() {
    if (typeof window !== "undefined") window.dispatchEvent(new Event(eventName));
  }
  function getClientCampaignSnapshot(): CampaignSaveLoadResult {
    if (typeof window === "undefined") return SERVER_SNAPSHOT;
    try {
      const raw = window.localStorage.getItem(key);
      if (pending && raw === failedRaw) return cachedSnapshot;
      if (raw === cachedRaw && !pending) return cachedSnapshot;
      pending = false;
      cachedRaw = raw;
      cachedSnapshot = parseCampaignSave(raw);
    } catch {
      // Preserve in-memory progress if access becomes unavailable.
    }
    return cachedSnapshot;
  }
  function subscribeCampaignStore(onStoreChange: () => void) {
    if (typeof window === "undefined") return () => {};
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === key) {
        cachedRaw = undefined;
        onStoreChange();
      }
    };
    window.addEventListener(eventName, onStoreChange);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(eventName, onStoreChange);
      window.removeEventListener("storage", onStorage);
    };
  }
  function commitCampaignSave(next: CampaignSaveV1) {
    if (typeof window !== "undefined") {
      const serialized = JSON.stringify(next);
      try {
        failedRaw = window.localStorage.getItem(key);
        // A slot deleted in another tab must not be recreated by a stale session.
        if (key !== CAMPAIGN_STORAGE_KEY && failedRaw === null) {
          pending = false;
          cachedRaw = null;
          cachedSnapshot = parseCampaignSave(null);
          emit();
          return cachedSnapshot.save;
        }
        window.localStorage.setItem(key, serialized);
        cachedRaw = serialized;
        pending = false;
        cachedSnapshot = { save: next, source: "restored" };
      } catch {
        pending = true;
        cachedSnapshot = { save: next, source: "restored", warning: "Não foi possível salvar neste navegador. Não feche a partida; libere espaço e tente novamente." };
      }
      emit();
    }
    return next;
  }
  function resetCampaignStore() {
    const fresh = createInitialCampaignSave();
    if (typeof window !== "undefined") {
      // Only legacy callers may reset; a selected slot is never deleted.
      if (key !== CAMPAIGN_STORAGE_KEY) return getClientCampaignSnapshot().save;
      clearCampaignSaveFromStorage(window.localStorage);
      cachedRaw = null;
      pending = false;
      cachedSnapshot = { save: fresh, source: "fresh" };
      emit();
    }
    return fresh;
  }
  return {
    getClientCampaignSnapshot,
    getServerCampaignSnapshot: () => SERVER_SNAPSHOT,
    subscribeCampaignStore, commitCampaignSave, resetCampaignStore,
    hasUnsavedChanges: () => pending,
    retrySave: () => commitCampaignSave(cachedSnapshot.save),
  };
}

export const legacyCampaignStore = createCampaignStore(CAMPAIGN_STORAGE_KEY);
export const {
  getClientCampaignSnapshot, getServerCampaignSnapshot,
  subscribeCampaignStore, commitCampaignSave, resetCampaignStore,
} = legacyCampaignStore;
export type CampaignStore = ReturnType<typeof createCampaignStore>;
