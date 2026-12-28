import { persistentRewardMonsters } from "@/lib/rules/spells/p3b-summoning/state-projection";
import { getCatalogItem } from "@/lib/data/srd";
import { applyInventoryEquipmentCommand, type InventoryEquipmentCommand } from "@/lib/game/inventory";
import { rollLoot } from "@/lib/game/loot";
import { mergeProgress, partyXpGain } from "@/lib/game/progression";
import { replaceToken } from "@/lib/game/token";
import { defaultTokenForClass } from "@/lib/minis/kaykit";
import type { InteractiveRollConfig } from "@/lib/rules/interactive-rolls";
import type { CharacterBuild, CombatState } from "@/lib/rules/types";
import { DEFAULT_CAMPAIGN_SETTINGS } from "./adaptive";
import { createCampaignCampState } from "./camp";
import {
  getActiveStoryCompanionsForParty,
  syncStoryCompanionsFromCombat,
} from "./companions";
import { recordFreshStoryCompanionDeaths } from "./companion-return/evaluator";
import { buildCampaignChapterCombat } from "./encounter";
import { getLegalExplorationEventIds } from "./exploration/catalog";
import {
  assertPartyCanEnterEncounter,
  clearAuthoritativePrepWindows,
  consolidateCombatVictoryResources,
  JOURNEY_RESOURCES_VERSION,
} from "./journey-resources";
import {
  createCampaignEncounterVision,
  partyHasAnyLightItem,
  syncCampaignCombatVision,
} from "./vision";
import { createAutoPostCombatState } from "./post-combat";
import {
  hasBlockingPostCombatSecondaryEncounter,
  isActivePostCombatSecondaryEncounter,
  isDefeatedPostCombatSecondaryEncounter,
  retryPostCombatSecondaryCombat,
  updatePostCombatSecondaryCombat,
} from "./post-combat-mimic";
import type {
  CampaignCampStage, CampaignChapter, CampaignEncounterReward, CampaignEncounterStage, CampaignJourneyProgress,
  CampaignSaveV1, CampaignStage,
} from "./types";
import { CAMPAIGN_VALDORIA, canAccessChapter, getCampaignChapter } from "./valdoria";

const unique = (list: string[], value?: string) => value ? [...new Set([...list, value])] : [...list];
const cloneParty = (party: CharacterBuild[]) => structuredClone(party);
function bump(save: CampaignSaveV1, patch: Partial<CampaignSaveV1>, timestamp?: string): CampaignSaveV1 {
  return { ...save, ...patch, revision: save.revision + 1, updatedAt: timestamp ?? new Date().toISOString() };
}

export function journeyProgress(save: CampaignSaveV1, chapterId = save.activeChapterId): CampaignJourneyProgress | undefined {
  return save.journeys?.[chapterId];
}
export function journeyStage(save: CampaignSaveV1, chapterId = save.activeChapterId): CampaignStage | undefined {
  const chapter = getCampaignChapter(chapterId);
  const progress = journeyProgress(save, chapterId);
  return chapter?.journey?.stages.find((stage) => stage.id === progress?.stageId);
}
export function hasJourneyProgress(save: CampaignSaveV1): boolean {
  return Object.keys(save.journeys ?? {}).length > 0;
}
export function latestJourney(save: CampaignSaveV1): CampaignJourneyProgress | undefined {
  return [...CAMPAIGN_VALDORIA.chapters].reverse().map((chapter) => journeyProgress(save, chapter.id)).find(Boolean);
}
function storeJourney(save: CampaignSaveV1, progress: CampaignJourneyProgress) {
  return { ...(save.journeys ?? {}), [progress.chapterId]: progress };
}
function initialJourney(chapter: CampaignChapter): CampaignJourneyProgress {
  if (!chapter.journey) throw new Error("Capítulo sem roteiro.");
  return { chapterId: chapter.id, stageId: chapter.journey.firstStageId, completed: false,
    completedStageIds: [], choices: {}, events: [], encounterAttempts: {}, rewards: {} };
}

export function openJourneyChapter(save: CampaignSaveV1, chapter: CampaignChapter, timestamp?: string): CampaignSaveV1 {
  if (!chapter.journey || !canAccessChapter(chapter, save.completedChapterIds)) return save;
  const latest = latestJourney(save);
  if (latest && (getCampaignChapter(latest.chapterId)?.number ?? 0) > chapter.number) return save;
  const existing = journeyProgress(save, chapter.id);
  const progress = existing ?? initialJourney(chapter);
  const stage = chapter.journey.stages.find((item) => item.id === progress.stageId);
  const keepCombat = Boolean(existing && save.activeChapterId === chapter.id &&
    (stage?.kind === "encounter" || stage?.kind === "camp") &&
    save.checkpoint?.encounterId === stage.encounter.id && save.checkpoint?.stageId === stage.id && save.activeCombat);
  const keepCamp = Boolean(
    !progress.completed && !keepCombat && stage?.kind === "camp" &&
    save.activeCamp?.stageId === stage.id && save.activeCamp?.encounterId === stage.encounter.id,
  );
  const nextCamp =
    !progress.completed && !keepCombat && stage?.kind === "camp"
      ? (keepCamp
          ? save.activeCamp!
          : createCampaignCampState(stage, save.party, (progress.encounterAttempts[stage.encounter.id] ?? 0) + 1))
      : null;
  return bump(save, {
    activeChapterId: chapter.id, prologueCompleted: true,
    phase: progress.completed ? "chapter_complete" : keepCombat ? "combat" : "chapter_scene",
    journeys: storeJourney(save, progress),
    activeCamp: nextCamp,
    activeCombat: keepCombat ? save.activeCombat : null,
    activeCombatVision: keepCombat ? (save.activeCombatVision ?? null) : null,
    checkpoint: keepCombat ? save.checkpoint : null,
    lastEncounterSummary: keepCombat ? save.lastEncounterSummary : null,
  }, timestamp);
}
function transition(save: CampaignSaveV1, progress: CampaignJourneyProgress, stage: CampaignStage, next: string, event?: string, timestamp?: string): CampaignSaveV1 {
  const chapter = getCampaignChapter(progress.chapterId);
  const nextStage = chapter?.journey?.stages.find((item) => item.id === next);
  if (!nextStage) return save;
  const updated: CampaignJourneyProgress = {
    ...progress, stageId: next, completedStageIds: unique(progress.completedStageIds, stage.id),
    events: unique(progress.events, event),
  };
  const nextCamp =
    nextStage.kind === "camp"
      ? createCampaignCampState(nextStage, save.party, (updated.encounterAttempts[nextStage.encounter.id] ?? 0) + 1)
      : null;
  return bump(save, {
    phase: "chapter_scene", journeys: storeJourney(save, updated),
    activeCamp: nextCamp,
    activeCombat: null, activeCombatVision: null, checkpoint: null, lastEncounterSummary: null, postCombat: null,
  }, timestamp);
}

function hasPendingTrapRoll(save: CampaignSaveV1): boolean {
  return Boolean(save.exploration?.pendingTrapRolls?.some((r) => r.status === "pending"));
}

export function advanceJourneyScene(save: CampaignSaveV1, timestamp?: string): CampaignSaveV1 {
  if (hasPendingTrapRoll(save)) return save;
  if (save.dynamicCamp) throw new Error("Encerre o acampamento antes de avançar a cena.");
  const progress = journeyProgress(save), stage = journeyStage(save);
  if (save.phase !== "chapter_scene" || !progress || progress.completed || stage?.kind !== "scene") return save;
  return transition(save, progress, stage, stage.nextStageId, stage.event, timestamp);
}
export function chooseJourneyOption(save: CampaignSaveV1, optionId: string, timestamp?: string): CampaignSaveV1 {
  if (hasPendingTrapRoll(save)) return save;
  if (save.dynamicCamp) throw new Error("Encerre o acampamento antes de escolher um caminho da história.");
  const progress = journeyProgress(save), stage = journeyStage(save);
  if (save.phase !== "chapter_scene" || !progress || progress.completed || stage?.kind !== "choice" || progress.choices[stage.id]) return save;
  const option = stage.options.find((item) => item.id === optionId);
  if (!option) return save;
  let nextSave = save;
  let nextProgress: CampaignJourneyProgress = { ...progress, choices: { ...progress.choices, [stage.id]: option.id } };
  if (option.lendLightIfNone && save.party.length > 0 && !partyHasAnyLightItem(save.party)) {
    const party = cloneParty(save.party);
    const lead = party[0]!;
    lead.bag = [...(lead.bag ?? []), option.lendLightIfNone.itemId];
    nextSave = { ...save, party };
    nextProgress = { ...nextProgress, events: unique(nextProgress.events, option.lendLightIfNone.event) };
  }
  return transition(nextSave, nextProgress, stage, option.nextStageId, option.event, timestamp);
}
function hasPendingStageRoute(save: CampaignSaveV1, chapterId: string, stageId: string): boolean {
  const targets = save.exploration?.targets;
  if (!targets) return false;
  return Object.values(targets).some(
    (record) => record.chapterId === chapterId && record.stageId === stageId && Boolean(record.route && !record.route.applied),
  );
}

export function skipOptionalEncounter(save: CampaignSaveV1, timestamp?: string): CampaignSaveV1 {
  if (hasPendingTrapRoll(save)) return save;
  if (save.dynamicCamp) throw new Error("Encerre o acampamento antes de pular um encontro.");
  const progress = journeyProgress(save), stage = journeyStage(save);
  if (!progress || progress.completed || stage?.kind !== "encounter" || !stage.optional || progress.rewards[stage.encounter.id]) return save;
  if (save.phase !== "chapter_scene" && !(save.phase === "combat" && save.activeCombat?.status === "party_lost")) return save;
  if (save.phase === "chapter_scene" && hasPendingStageRoute(save, progress.chapterId, stage.id)) return save;
  return transition(save, progress, stage, stage.optional.skipToStageId, stage.optional.event, timestamp);
}

function buildJourneyEncounter(
  save: CampaignSaveV1,
  stage: CampaignEncounterStage | CampaignCampStage,
  retry: boolean,
  timestamp?: string,
  interactiveRolls?: InteractiveRollConfig,
): CampaignSaveV1 {
  if (!retry && hasPendingTrapRoll(save)) {
    throw new Error("Resolva as rolagens pendentes de armadilha antes de iniciar o combate.");
  }
  const progress = journeyProgress(save), chapter = getCampaignChapter(save.activeChapterId);
  if (!progress || !chapter || progress.completed || !canAccessChapter(chapter, save.completedChapterIds)) throw new Error("Capítulo bloqueado.");
  if (progress.rewards[stage.encounter.id]) return save;
  const campSnap =
    stage.kind === "camp"
      ? retry
        ? save.checkpoint?.campSnapshot
        : save.activeCamp &&
            save.activeCamp.stageId === stage.id &&
            (save.activeCamp.phase === "alerted" || save.activeCamp.phase === "ambush_ready")
          ? {
              placements: structuredClone(save.activeCamp.placements),
              partyAlerted: save.activeCamp.partyAlerted,
              enemySpawns: save.activeCamp.revealedEnemies.map((e) => ({ ...e.position })),
            }
          : undefined
      : undefined;
  if (stage.kind === "camp" && !campSnap) return save;

  const party = retry && save.checkpoint?.encounterId === stage.encounter.id && save.checkpoint.stageId === stage.id
    ? cloneParty(save.checkpoint.partySnapshot) : cloneParty(save.party);
  const partyVitals =
    retry && save.checkpoint?.encounterId === stage.encounter.id && save.checkpoint.stageId === stage.id
      ? (save.checkpoint.partyVitalsSnapshot ? structuredClone(save.checkpoint.partyVitalsSnapshot) : undefined)
      : save.partyVitals;
  const companions =
    retry &&
    save.checkpoint?.encounterId === stage.encounter.id &&
    save.checkpoint.stageId === stage.id &&
    save.checkpoint.companionsSnapshot !== undefined
      ? structuredClone(save.checkpoint.companionsSnapshot)
      : save.companions
        ? structuredClone(save.companions)
        : undefined;
  const companionReturnState =
    retry &&
    save.checkpoint?.encounterId === stage.encounter.id &&
    save.checkpoint.stageId === stage.id &&
    save.checkpoint.companionReturnStateSnapshot !== undefined
      ? structuredClone(save.checkpoint.companionReturnStateSnapshot)
      : save.companionReturnState
        ? structuredClone(save.companionReturnState)
        : undefined;
  const journeyClock =
    retry &&
    save.checkpoint?.encounterId === stage.encounter.id &&
    save.checkpoint.stageId === stage.id &&
    save.checkpoint.journeyClockSnapshot !== undefined
      ? structuredClone(save.checkpoint.journeyClockSnapshot)
      : save.journeyClock
        ? structuredClone(save.journeyClock)
        : undefined;
  const journeyResources =
    retry &&
    save.checkpoint?.encounterId === stage.encounter.id &&
    save.checkpoint.stageId === stage.id &&
    save.checkpoint.journeyResourcesSnapshot !== undefined
      ? structuredClone(save.checkpoint.journeyResourcesSnapshot)
      : save.journeyResources
        ? structuredClone(save.journeyResources)
        : undefined;
  if (save.journeyResourcesVersion === JOURNEY_RESOURCES_VERSION) {
    const readiness = assertPartyCanEnterEncounter(party, partyVitals);
    if (!readiness.ok) {
      throw new Error(readiness.reason);
    }
  }
  const attempt = (progress.encounterAttempts[stage.encounter.id] ?? 0) + 1;
  const settings = save.settings ?? (chapter.number >= 3 ? DEFAULT_CAMPAIGN_SETTINGS : undefined);

  const partyPositionsOverride = campSnap
    ? Object.fromEntries(
        party.map((hero) => {
          const p = campSnap.placements[hero.id];
          return [
            hero.id,
            p
              ? {
                  position: { ...p.position },
                  facing: p.facing,
                  prone: !campSnap.partyAlerted && p.stance === "sleeping",
                }
              : { position: { x: 6, y: 4 }, facing: 180, prone: false },
          ];
        }),
      )
    : retry && save.checkpoint?.encounterId === stage.encounter.id && save.checkpoint.stageId === stage.id
      ? save.checkpoint.partyPositionsSnapshot
      : undefined;

  const planOverride =
    retry && settings
      ? save.checkpoint?.plan
      : stage.kind === "camp" && save.activeCamp?.plan
        ? save.activeCamp.plan
        : undefined;

  const { combat, plan } = buildCampaignChapterCombat({
    chapter,
    party,
    partyVitals,
    journeyResourcesVersion: save.journeyResourcesVersion,
    companions: getActiveStoryCompanionsForParty(companions, party),
    companionReturnState,
    attempt,
    encounter: stage.encounter,
    settings,
    planOverride,
    partyPositionsOverride,
    enemyPositionsOverride: campSnap?.enemySpawns,
    activeEvents: progress.events,
    ...(interactiveRolls ? { interactiveRolls } : {}),
  });

  const partyPositionsSnapshot =
    !campSnap && stage.encounter.partySpawnsByEvent
      ? Object.fromEntries(
          combat.combatants
            .filter((c) => c.team === "party" && !c.companionMeta)
            .map((c) => [c.id, { position: { ...c.position }, facing: c.facing ?? 90 }]),
        )
      : undefined;

  let activeCombatVision = createCampaignEncounterVision(stage.encounter, combat);
  if (activeCombatVision && stage.kind === "camp" && !retry && save.activeCamp?.vision) {
    const heroLights = save.activeCamp.vision.lightSources.filter(
      (s) => s.active && s.id.startsWith("hero-light:"),
    );
    if (heroLights.length > 0) {
      activeCombatVision =
        syncCampaignCombatVision(
          {
            ...activeCombatVision,
            lightSources: [...activeCombatVision.lightSources, ...structuredClone(heroLights)],
          },
          combat,
        ) ?? activeCombatVision;
    }
  }

  const now = timestamp ?? new Date().toISOString();
  const campEvent =
    stage.kind === "camp" && campSnap
      ? campSnap.partyAlerted
        ? stage.alertedEvent
        : stage.ambushedEvent
      : undefined;
  const updated = {
    ...progress,
    encounterAttempts: { ...progress.encounterAttempts, [stage.encounter.id]: attempt },
    events: unique(progress.events, campEvent),
  };
  const clearedJourneyResources = journeyResources
    ? {
        ...journeyResources,
        prepByHero: clearAuthoritativePrepWindows(journeyResources.prepByHero),
      }
    : undefined;
  return bump(save, {
    phase: "combat",
    party,
    ...(partyVitals ? { partyVitals } : {}),
    ...(companions !== undefined ? { companions } : {}),
    ...(companionReturnState !== undefined ? { companionReturnState } : {}),
    ...(journeyClock !== undefined ? { journeyClock } : {}),
    ...(clearedJourneyResources !== undefined ? { journeyResources: clearedJourneyResources } : {}),
    activeCamp: null,
    activeCombat: combat,
    activeCombatVision,
    postCombat: null,
    lastEncounterSummary: null,
    checkpoint: {
      chapterId: chapter.id,
      stageId: stage.id,
      encounterId: stage.encounter.id,
      partySnapshot: cloneParty(party),
      ...(partyVitals ? { partyVitalsSnapshot: structuredClone(partyVitals) } : {}),
      ...(companions !== undefined ? { companionsSnapshot: structuredClone(companions) } : {}),
      ...(companionReturnState !== undefined
        ? { companionReturnStateSnapshot: structuredClone(companionReturnState) }
        : {}),
      ...(journeyClock !== undefined ? { journeyClockSnapshot: structuredClone(journeyClock) } : {}),
      ...(clearedJourneyResources !== undefined
        ? { journeyResourcesSnapshot: structuredClone(clearedJourneyResources) }
        : {}),
      ...(settings ? { plan } : {}),
      ...(partyPositionsSnapshot ? { partyPositionsSnapshot } : {}),
      ...(campSnap ? { campSnapshot: structuredClone(campSnap) } : {}),
      attempt,
      savedAt: now,
    },
    chapterAttempts: { ...save.chapterAttempts, [chapter.id]: (save.chapterAttempts[chapter.id] ?? 0) + 1 },
    journeys: storeJourney(save, updated),
  }, now);
}

export function startJourneyEncounter(
  save: CampaignSaveV1,
  timestamp?: string,
  interactiveRolls?: InteractiveRollConfig,
): CampaignSaveV1 {
  if (save.dynamicCamp) throw new Error("Encerre o acampamento antes de iniciar um encontro da história.");
  const stage = journeyStage(save);
  if (save.phase !== "chapter_scene" || (stage?.kind !== "encounter" && stage?.kind !== "camp")) return save;
  if (hasPendingStageRoute(save, save.activeChapterId, stage.id)) return save;
  return buildJourneyEncounter(save, stage, false, timestamp, interactiveRolls);
}
export function retryJourneyEncounter(
  save: CampaignSaveV1,
  timestamp?: string,
  interactiveRolls?: InteractiveRollConfig,
): CampaignSaveV1 {
  if (save.dynamicCamp) throw new Error("Encerre o acampamento antes de reiniciar um encontro da história.");
  if (isDefeatedPostCombatSecondaryEncounter(save)) {
    return retryPostCombatSecondaryCombat(save, timestamp, interactiveRolls);
  }
  const stage = journeyStage(save);
  if (save.phase !== "combat" || save.activeCombat?.status !== "party_lost" ||
      (stage?.kind !== "encounter" && stage?.kind !== "camp") ||
      save.checkpoint?.encounterId !== stage.encounter.id || save.checkpoint.stageId !== stage.id) return save;
  return buildJourneyEncounter(save, stage, true, timestamp, interactiveRolls);
}

export function updateJourneyCombat(save: CampaignSaveV1, combat: CombatState, timestamp?: string): CampaignSaveV1 {
  // Adapter explícito de combate secundário (ex.: Mímico Cap. 5) ANTES da validação de prefixo dos orcs.
  if (isActivePostCombatSecondaryEncounter(save)) {
    return updatePostCombatSecondaryCombat(save, combat, timestamp);
  }
  const progress = journeyProgress(save), stage = journeyStage(save);
  const active = save.activeCombat;
  if (save.phase !== "combat" || !progress ||
      (stage?.kind !== "encounter" && stage?.kind !== "camp") || !active ||
      save.checkpoint?.encounterId !== stage.encounter.id || save.checkpoint.stageId !== stage.id ||
      active.seed !== combat.seed || active.status !== "active") return save;
  const monsters = persistentRewardMonsters(combat);
  if (!monsters.length || monsters.some((unit) => !unit.id.startsWith(stage.encounter.id + "-enemy-"))) return save;
  const activeCombatVision = syncCampaignCombatVision(save.activeCombatVision, combat);
  if (combat.status === "active") return bump(save, { activeCombat: combat, ...(activeCombatVision ? { activeCombatVision } : {}) }, timestamp);
  const won = combat.status === "party_won";
  const alreadyRewarded = Boolean(progress.rewards[stage.encounter.id]);
  const settledAt = timestamp ?? new Date().toISOString();
  let party = save.party;
  let updated = progress;
  if (won && !alreadyRewarded) {
    const xpEach = partyXpGain(party.map((hero) => hero.level), monsters.map((unit) => unit.cr));
    const results: CampaignEncounterReward = { encounterId: stage.encounter.id, grantedAt: settledAt,
      xpEach, itemsByHero: {}, usedItemsByHero: {} };
    party = party.map((hero, index) => {
      const loot = rollLoot({ build: hero, stage: stage.lootStage, seed: combat.seed, index });
      const unit = combat.combatants.find((entry) => entry.id === hero.id);
      const used = unit?.usedItems ?? [];
      results.itemsByHero[hero.id] = loot;
      results.usedItemsByHero[hero.id] = [...used];
      // Consumíveis (incluindo instâncias com cargas) são conciliados idempotentemente abaixo.
      return mergeProgress(hero, xpEach, loot, []);
    });
    updated = { ...progress, rewards: { ...progress.rewards, [stage.encounter.id]: results }, events: unique(progress.events, stage.victoryEvent) };
  }
  const combatKey = `${stage.encounter.id}:seed:${combat.seed}:attempt:${save.checkpoint?.attempt ?? 1}`;
  const consolidated = won
    ? consolidateCombatVictoryResources({
        save,
        combat,
        rewardedParty: party,
        combatKey,
        timestamp: settledAt,
      })
    : null;
  if (consolidated) {
    party = consolidated.party;
  }
  const syncedCompanions = won
    ? syncStoryCompanionsFromCombat(save.companions, party, combat, settledAt)
    : save.companions;
  const nextReturnState = won
    ? recordFreshStoryCompanionDeaths(
        save.companions,
        syncedCompanions,
        save.companionReturnState,
        consolidated?.journeyClock.elapsedSeconds ?? save.journeyClock?.elapsedSeconds ?? 0,
      )
    : save.companionReturnState;
  const autoPostCombat = won
    ? createAutoPostCombatState(save, stage.encounter.id, combat, settledAt)
    : undefined;
  return bump(save, {
    activeCombat: combat,
    ...(activeCombatVision ? { activeCombatVision } : {}),
    postCombat: autoPostCombat ?? null,
    party,
    ...(consolidated ? { partyVitals: consolidated.partyVitals } : {}),
    ...(consolidated && (save.journeyResourcesVersion === JOURNEY_RESOURCES_VERSION || save.journeyClock)
      ? {
          journeyClock: consolidated.journeyClock,
          journeyResources: consolidated.journeyResources,
        }
      : {}),
    ...(syncedCompanions !== undefined ? { companions: syncedCompanions } : {}),
    ...(nextReturnState !== undefined ? { companionReturnState: nextReturnState } : {}),
    journeys: storeJourney(save, updated),
    lastEncounterSummary: {
      chapterId: save.activeChapterId, encounterId: stage.encounter.id,
      status: won ? "party_won" : "party_lost", rounds: combat.round,
      defeatedEnemies: monsters.filter((unit) => won || unit.hp <= 0 || unit.conditions.includes("dead")).map((unit) => unit.name),
      rewardNewlyGranted: won && !alreadyRewarded,
    },
  }, settledAt);
}

export function advanceJourneyEncounter(save: CampaignSaveV1, timestamp?: string): CampaignSaveV1 {
  if (hasPendingTrapRoll(save)) return save;
  if (hasBlockingPostCombatSecondaryEncounter(save)) return save;
  if (save.dynamicCamp) throw new Error("Encerre o acampamento antes de avançar após o encontro.");
  const progress = journeyProgress(save), stage = journeyStage(save);
  if (!progress || (stage?.kind !== "encounter" && stage?.kind !== "camp") || save.phase !== "combat" || save.activeCombat?.status !== "party_won" || !progress.rewards[stage.encounter.id]) return save;
  return transition(save, progress, stage, stage.nextStageId, undefined, timestamp);
}
export function finishJourney(save: CampaignSaveV1, timestamp?: string): CampaignSaveV1 {
  if (hasPendingTrapRoll(save)) return save;
  if (hasBlockingPostCombatSecondaryEncounter(save)) return save;
  if (save.dynamicCamp) throw new Error("Encerre o acampamento antes de concluir o capítulo.");
  const progress = journeyProgress(save), stage = journeyStage(save), chapter = getCampaignChapter(save.activeChapterId);
  if (!progress || progress.completed || stage?.kind !== "ending" || !chapter?.journey || save.phase !== "chapter_scene" ||
      !chapter.journey.requiredEncounterIds.every((id) => progress.rewards[id])) return save;
  const updated: CampaignJourneyProgress = { ...progress, completed: true, completedStageIds: unique(progress.completedStageIds, stage.id) };
  // Final de capítulo não é, por si só, um descanso de 8 horas. Preservar vitais.
  return bump(save, {
    phase: "chapter_complete", journeys: storeJourney(save, updated), activeCombat: null, activeCombatVision: null, checkpoint: null, postCombat: null,
    completedChapterIds: unique(save.completedChapterIds, chapter.id),
    claimedRewards: { ...save.claimedRewards, [chapter.id]: save.claimedRewards[chapter.id] ?? {
      chapterId: chapter.id, grantedAt: timestamp ?? new Date().toISOString(), storyXpEach: 0,
      milestoneTitle: chapter.title, clueItems: [stage.title],
    } },
  }, timestamp);
}

export type CampaignEquipmentCommand = InventoryEquipmentCommand;
export function changeJourneyEquipment(save: CampaignSaveV1, heroId: string, command: CampaignEquipmentCommand, timestamp?: string): CampaignSaveV1 {
  if (save.dynamicCamp || (!hasJourneyProgress(save) && !save.settings) || save.phase === "combat" || (save.phase === "overview" && save.activeCombat && save.checkpoint)) {
    throw new Error("Edite o equipamento local apenas entre os encontros (fora de combate e acampamento ativo).");
  }
  const hero = save.party.find((item) => item.id === heroId);
  if (!hero) throw new Error("Herói não encontrado no grupo.");
  const result = applyInventoryEquipmentCommand(hero, command, { isTransformed: Boolean(save.partyVitals?.[heroId]?.activeTransformation) });
  if (!result.ok) throw new Error(result.error);
  return bump(save, { party: save.party.map((item) => item.id === heroId ? result.build : item) }, timestamp);
}
export function changeJourneyToken(save: CampaignSaveV1, heroId: string, tokenId: string, timestamp?: string): CampaignSaveV1 {
  if (save.dynamicCamp || save.phase === "combat" || (save.phase === "overview" && save.activeCombat && save.checkpoint)) {
    throw new Error("Edite o token apenas entre os encontros (fora de combate e acampamento ativo).");
  }
  const hero = save.party.find((item) => item.id === heroId);
  if (!hero) throw new Error("Herói não encontrado no grupo.");
  const result = replaceToken(hero, tokenId);
  if (!result.ok) throw new Error(result.error);
  const currentTokenId = hero.tokenId ?? defaultTokenForClass(hero.classId);
  if (currentTokenId === result.build.tokenId) return save;
  return bump(save, { party: save.party.map((item) => item.id === heroId ? result.build : item) }, timestamp);
}

/** Sanitiza apenas os capítulos encadeados. O save v1 original continua válido sem journeys. */
export function parseJourneys(raw: unknown): Record<string, CampaignJourneyProgress> | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const output: Record<string, CampaignJourneyProgress> = {};
  for (const [chapterId, value] of Object.entries(raw)) {
    const definition = getCampaignChapter(chapterId)?.journey;
    if (!definition || !value || typeof value !== "object") continue;
    const data = value as Partial<CampaignJourneyProgress>;
    const stage = definition.stages.find((item) => item.id === data.stageId);
    if (data.chapterId !== chapterId || !stage) continue;
    const encounterIds = new Set(
      definition.stages
        .filter((item): item is CampaignEncounterStage | CampaignCampStage => item.kind === "encounter" || item.kind === "camp")
        .map((item) => item.encounter.id),
    );
    const legalEvents = new Set([
      ...definition.stages.flatMap((item) =>
        item.kind === "scene"
          ? [item.event]
          : item.kind === "choice"
            ? item.options.flatMap((option) => [option.event, option.lendLightIfNone?.event])
            : item.kind === "encounter"
              ? [item.victoryEvent, item.optional?.event]
              : item.kind === "camp"
                ? [item.victoryEvent, item.avoidEvent, item.alertedEvent, item.ambushedEvent]
                : [],
      ).filter(Boolean),
      ...getLegalExplorationEventIds(chapterId),
    ]);
    const stageIds = new Set(definition.stages.map((item) => item.id));
    const completedStageIds = Array.isArray(data.completedStageIds) ? [...new Set(data.completedStageIds.filter((id) => stageIds.has(id)))] : [];
    const events = Array.isArray(data.events) ? [...new Set(data.events.filter((event) => legalEvents.has(event)))] : [];
    const choices: Record<string, string> = {};
    for (const [id, option] of Object.entries(data.choices ?? {})) {
      const item = definition.stages.find((entry) => entry.id === id);
      if (item?.kind === "choice" && item.options.some((entry) => entry.id === option)) choices[id] = option;
    }
    const encounterAttempts: Record<string, number> = {};
    for (const [id, attempt] of Object.entries(data.encounterAttempts ?? {})) {
      if (encounterIds.has(id) && Number.isSafeInteger(attempt) && attempt >= 1) encounterAttempts[id] = attempt;
    }
    const rewards: Record<string, CampaignEncounterReward> = {};
    for (const [id, reward] of Object.entries(data.rewards ?? {})) {
      if (!encounterIds.has(id) || !reward || reward.encounterId !== id || typeof reward.grantedAt !== "string" ||
          typeof reward.xpEach !== "number" || !Number.isFinite(reward.xpEach) || reward.xpEach < 0) continue;
      const itemMap = (rawMap: unknown): Record<string, string[]> => {
        if (!rawMap || typeof rawMap !== "object") return {};
        return Object.fromEntries(Object.entries(rawMap).filter(([heroId, items]) => heroId.length > 0 && Array.isArray(items)).map(([heroId, items]) =>
          [heroId, (items as unknown[]).filter((item): item is string => typeof item === "string" && !!getCatalogItem(item))]));
      };
      rewards[id] = { encounterId: id, grantedAt: reward.grantedAt, xpEach: reward.xpEach, itemsByHero: itemMap(reward.itemsByHero), usedItemsByHero: itemMap(reward.usedItemsByHero) };
    }
    const completed = data.completed === true && stage.kind === "ending" && completedStageIds.includes(stage.id) && definition.requiredEncounterIds.every((id) => rewards[id]);
    output[chapterId] = { chapterId, stageId: stage.id, completed, completedStageIds, choices, events, encounterAttempts, rewards };
  }
  return Object.keys(output).length ? output : undefined;
}
