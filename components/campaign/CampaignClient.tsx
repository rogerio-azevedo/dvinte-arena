"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ArenaClient } from "@/components/ArenaClient";
import { CharacterWizard } from "@/components/CharacterWizard";
import { stepMonsterAction } from "@/lib/ai/tactics";
import {
  EMPTY_CHARACTERS,
  getCharactersAuthStatus,
  loadCharacters,
  loadLegacyCharacters,
  refreshCharacters,
  subscribeCharacters,
} from "@/lib/client/characters";
import { fetchStoryAccountCompanions } from "@/lib/client/story-companions";
import { DEFAULT_CAMPAIGN_SETTINGS } from "@/lib/campaign/adaptive";
import {
  evadeCampEncounter,
  ignoreCampCueToAmbush,
  moveHeroInCamp,
  resolveCampPerception,
  setHeroStanceInCamp,
  startCampNightWatch,
  toggleHeroLightInCamp,
} from "@/lib/campaign/camp";
import {
  isPlayerControlledStoryCombatant,
  reconcileStorySaveCompanions,
  selectStoryCompanionsForParty,
  sourceCharacterIdFromStoryHeroId,
  type StoryAuthorizedCompanionSource,
} from "@/lib/campaign/companions";
import { planCampaignEncounter } from "@/lib/campaign/encounter";
import {
  advanceJourneyEncounter, advanceJourneyScene, changeJourneyEquipment, changeJourneyToken, chooseJourneyOption,
  finishJourney, hasJourneyProgress, journeyProgress, journeyStage, latestJourney, skipOptionalEncounter,
  type CampaignEquipmentCommand,
} from "@/lib/campaign/journey";
import {
  acceptDynamicCampDefeat,
  closeDynamicCamp,
  confirmDynamicCampNight,
  expireDynamicCampPendingRolls,
  getDynamicCampEligibility,
  openDynamicCamp,
  resolveDynamicCampChoice,
  resolveDynamicCampPendingRoll,
  resolveDynamicCampWatchCheck,
  resumeDynamicCampRest,
  retryDynamicCampCombat,
  updateDynamicCampCombat,
  updateDynamicCampPlan,
} from "@/lib/campaign/dynamic-camp";
import { applyExplorationOutcome } from "@/lib/campaign/exploration";
import {
  applyStoryGrimoirePrepSync,
  previewStoryGrimoirePrepSync,
  resolveAuthorizedGrimoireSourceId,
  type GrimoireSyncPreview,
} from "@/lib/campaign/grimoire-sync";
import {
  applyStoryLegacyDeathValidation,
  executeDruidReplacementRitual,
  executeSanctuaryDiamondPurchase,
  executeStoryClericCompanionResurrection,
  executeStoryTempleCompanionService,
  getEffectiveStoryCompanionReturnState,
} from "@/lib/campaign/companion-return";
import {
  executeOutOfCombatAction,
  type OutOfCombatActionInput,
} from "@/lib/campaign/out-of-combat";
import {
  buildPilotRoster,
  campaignHeroCopyId,
  cloneCharacterForCampaign,
  createCampaignPilotHero,
} from "@/lib/campaign/party";
import {
  legacyCampaignStore, type CampaignStore,
  beginPrologue,
  campaignSetupLocked,
  configureCampaign,
  prepareNewCampaign,
  completePrologue,
  finishChapterScreen,
  openChapterIntro,
  restartChapterFromCheckpoint,
  resumeCampaignProgress,
  returnToCampaignOverview,
  setCampaignParty,
  startChapterCombat,
  toggleActiveCombatHeroLight,
  updateActiveCombat,
} from "@/lib/campaign/storage";
import {
  currentActorIsHiddenMonster,
  getHeroActiveLightIds,
  heroOwnedLightItems,
  projectCampaignCombatForViewer,
  resolveCampaignActionWithFogBump,
  type HeroLightItemId,
} from "@/lib/campaign/vision";
import { CAMPAIGN_SAVE_VERSION } from "@/lib/campaign/types";
import {
  CAMPAIGN_VALDORIA,
  canAccessChapter,
  FIRST_CHAPTER_ID,
  getCampaignChapter,
  getNextChapter,
} from "@/lib/campaign/valdoria";
import { applyPlayerAction } from "@/lib/game/arena-session";
import { tallyDamage } from "@/lib/game/damage-meter";
import { MAX_PARTY_SIZE } from "@/lib/game/progression";
import { currentActor, expirePendingRolls } from "@/lib/rules/combat/engine";
import { hasBlockingPendingRolls, isInitiativePending } from "@/lib/rules/interactive-rolls";
import { canAct, isOutOfFight } from "@/lib/rules/conditions";
import {
  beginPostCombatExploration,
  buildPostCombatLiveCue,
  buildPostCombatMarkers,
  getPostCombatSpec,
  hasPostCombatExplorationSpec,
  interactInPostCombat,
  moveHeroInPostCombat,
  reactToPostCombatSense,
  resolveCurrentEncounterId,
  searchAreaInPostCombat,
  type PostCombatSense,
} from "@/lib/campaign/post-combat";
import {
  CH05_STRONGBOX_MIMIC_OBJECTIVE,
  CH05_STRONGBOX_MIMIC_TITLE,
  isActivePostCombatSecondaryEncounter,
  isDefeatedPostCombatSecondaryEncounter,
} from "@/lib/campaign/post-combat-mimic";
import { chebyshevSquares } from "@/lib/rules/grid";
import { LIGHT_SOURCE_PRESETS } from "@/lib/rules/vision";
import type { CharacterBuild, CombatAction, CombatState, Position } from "@/lib/rules/types";
import { CampaignCampScene } from "./CampaignCampScene";
import { DynamicCampPanel } from "./DynamicCampPanel";
import { CampaignExploration } from "./CampaignExploration";
import { CampaignInventory } from "./CampaignInventory";
import { CampaignEndOverlay, CampaignVictoryNotice } from "./CampaignEndOverlay";
import { CombatGrimoireNoticeBanner } from "./CombatGrimoireNoticeBanner";
import { CampaignJourneyPanel, CampaignJourneySummary } from "./CampaignJourneyPanel";
import { ChapterRoadmap } from "./ChapterRoadmap";
import { PartyResourcesPanel, type PartyCompanionReturnActions } from "./PartyResourcesPanel";
import { PartySelector } from "./PartySelector";
import { PostCombatBar } from "./PostCombatBar";
import { campaignBattlePreset } from "@/lib/minis/campaign-battle-presets";
import { StoryVideoPlayer } from "./StoryVideoPlayer";

const EMPTY_LEGACY: CharacterBuild[] = [];
let cachedLegacyRaw: string | null | undefined;
let cachedLegacyList: CharacterBuild[] = EMPTY_LEGACY;

function getLegacyCharactersSnapshot(): CharacterBuild[] {
  if (typeof window === "undefined") return EMPTY_LEGACY;
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem("dvinte.characters");
  } catch {
    return EMPTY_LEGACY;
  }
  if (raw === cachedLegacyRaw) return cachedLegacyList;
  cachedLegacyRaw = raw;
  cachedLegacyList = loadLegacyCharacters();
  return cachedLegacyList;
}

function subscribeLegacyStorage(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === "dvinte.characters") {
      cachedLegacyRaw = undefined;
      onStoreChange();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => window.removeEventListener("storage", onStorage);
}

function soloInteractiveRollsConfig() {
  return {
    enabled: true as const,
    defaultTimeoutMs: 10_000,
    nowMs: Date.now(),
  };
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

export function CampaignClient({ store = legacyCampaignStore, onSelectSave }: {
  store?: CampaignStore;
  onSelectSave?: () => void;
} = {}) {
  const { commitCampaignSave, getClientCampaignSnapshot, getServerCampaignSnapshot,
    resetCampaignStore, subscribeCampaignStore } = store;
  const snapshot = useSyncExternalStore(
    subscribeCampaignStore,
    getClientCampaignSnapshot,
    getServerCampaignSnapshot,
  );
  const legacyRoster = useSyncExternalStore(
    subscribeLegacyStorage,
    getLegacyCharactersSnapshot,
    () => EMPTY_LEGACY,
  );
  const accountCharacters = useSyncExternalStore(
    subscribeCharacters,
    loadCharacters,
    () => EMPTY_CHARACTERS,
  );
  const charactersAuthStatus = useSyncExternalStore(
    subscribeCharacters,
    getCharactersAuthStatus,
    () => "unknown" as const,
  );

  const save = snapshot.save;
  const [extraHeroes, setExtraHeroes] = useState<CharacterBuild[]>([]);
  const [heroSeedCounter, setHeroSeedCounter] = useState(1);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [partyNotice, setPartyNotice] = useState<string | null>(null);
  const [prepFeedback, setPrepFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [presenting, setPresenting] = useState(false);
  const [exploreHeroId, setExploreHeroId] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [coverFailed, setCoverFailed] = useState(false);
  const companionStartPending = useRef(false);
  const [accountCompanions, setAccountCompanions] = useState<StoryAuthorizedCompanionSource[]>([]);

  useEffect(() => {
    void refreshCharacters();
  }, []);

  const hasAccountPartyHeroes = useMemo(
    () =>
      accountCharacters.length > 0 ||
      save.party.some((hero) => Boolean(sourceCharacterIdFromStoryHeroId(hero.id))),
    [accountCharacters.length, save.party],
  );

  useEffect(() => {
    if (charactersAuthStatus !== "authenticated" || !hasAccountPartyHeroes) {
      return;
    }
    let cancelled = false;
    void fetchStoryAccountCompanions().then((list) => {
      if (!cancelled) setAccountCompanions(list);
    });
    return () => {
      cancelled = true;
    };
  }, [charactersAuthStatus, hasAccountPartyHeroes, accountCharacters]);

  // Hidrata saves Solo (inclusive saves legados) SOMENTE em transição segura fora de combate ativo.
  useEffect(() => {
    if (accountCompanions.length === 0) return;
    if (save.activeCombat?.status === "active") return;
    const reconciled = reconcileStorySaveCompanions(save, accountCompanions);
    if (reconciled !== save) {
      commitCampaignSave(reconciled);
    }
  }, [accountCompanions, save, commitCampaignSave]);

  const settings = save.settings ?? DEFAULT_CAMPAIGN_SETTINGS;
  const setupLocked = campaignSetupLocked(save);
  const baseRoster = useMemo(() => buildPilotRoster(settings.startingLevel), [settings.startingLevel]);
  const accountCopyIds = useMemo(
    () => new Set(accountCharacters.map((hero) => campaignHeroCopyId(hero.id))),
    [accountCharacters],
  );
  const localCustomHeroes = useMemo(() => {
    const byId = new Map<string, CharacterBuild>();
    for (const hero of [...extraHeroes, ...save.party]) {
      if (hero.id.startsWith("valdoria-copy-") && !accountCopyIds.has(hero.id)) {
        byId.set(hero.id, hero);
      }
    }
    return [...byId.values()];
  }, [extraHeroes, save.party, accountCopyIds]);
  const roster = useMemo(() => {
    const byId = new Map<string, CharacterBuild>();
    for (const hero of baseRoster) byId.set(hero.id, hero);
    for (const hero of extraHeroes) {
      if (!hero.id.startsWith("valdoria-copy-")) byId.set(hero.id, hero);
    }
    for (const hero of save.party) {
      if (!hero.id.startsWith("valdoria-copy-")) byId.set(hero.id, hero);
    }
    return [...byId.values()];
  }, [baseRoster, extraHeroes, save.party]);

  const activeChapter =
    getCampaignChapter(save.activeChapterId) ?? getCampaignChapter(FIRST_CHAPTER_ID)!;
  const firstChapter = getCampaignChapter(FIRST_CHAPTER_ID)!;
  const nextChapter = getNextChapter(activeChapter.id);
  const stage = journeyStage(save);
  const progress = journeyProgress(save);
  const latest = latestJourney(save);
  const journeyLocked = hasJourneyProgress(save);
  const partyLocked = journeyLocked || Boolean(save.settings && setupLocked);
  const nextAvailable = canAccessChapter(nextChapter, save.completedChapterIds);

  const encounterPreview = useMemo(() => {
    const nextAttempt = (save.chapterAttempts[firstChapter.id] ?? 0) + 1;
    return planCampaignEncounter(firstChapter, save.party, nextAttempt, undefined, save.settings ?? (!setupLocked ? settings : undefined));
  }, [firstChapter, save.party, save.chapterAttempts, save.settings, setupLocked, settings]);

  const activeCombat = save.phase === "combat" ? save.activeCombat : null;
  const nightCampCombat =
    save.dynamicCamp?.phase === "event_combat" ? (save.dynamicCamp.nightCombat ?? null) : null;
  const nightCampProjection = useMemo(
    () =>
      nightCampCombat
        ? projectCampaignCombatForViewer({
            combat: nightCampCombat,
            vision: save.dynamicCamp?.nightCombatVision,
          })
        : null,
    [nightCampCombat, save.dynamicCamp?.nightCombatVision],
  );
  const campEligibility = useMemo(() => getDynamicCampEligibility(save), [save]);
  const sourceCharactersById = useMemo(() => {
    const byId = new Map<string, CharacterBuild>();
    for (const c of legacyRoster) byId.set(c.id, c);
    for (const c of accountCharacters) byId.set(c.id, c);
    return byId;
  }, [legacyRoster, accountCharacters]);
  const grimoireSyncPreviews = useMemo(() => {
    if (sourceCharactersById.size === 0) return {} as Record<string, GrimoireSyncPreview>;
    const out: Record<string, GrimoireSyncPreview> = {};
    for (const hero of save.party) {
      const sourceId = resolveAuthorizedGrimoireSourceId(save, hero);
      if (!sourceId) continue;
      const sourceBuild = sourceCharactersById.get(sourceId);
      if (!sourceBuild) continue;
      try {
        out[hero.id] = previewStoryGrimoirePrepSync(save, { heroId: hero.id, sourceBuild });
      } catch {
        // Ignora heróis incompatíveis/não conjuradores
      }
    }
    return out;
  }, [sourceCharactersById, save]);
  const activeCombatGrimoireNotices = useMemo(
    () =>
      Object.values(grimoireSyncPreviews)
        .map((p) => p.combatNoticePt)
        .filter((n): n is string => Boolean(n)),
    [grimoireSyncPreviews],
  );
  const activeCombatScopeKey = activeCombat
    ? `${activeChapter.id}:${stage?.kind === "encounter" || stage?.kind === "camp" ? stage.encounter.id : "main"}:${save.checkpoint?.attempt ?? 0}:${activeCombat.seed}:${activeCombat.map.width}x${activeCombat.map.height}`
    : null;
  const [preMoveExplored, setPreMoveExplored] = useState<{
    scopeKey: string;
    exploredByKey: Record<string, string>;
  } | null>(null);
  const busy = monstersActing(activeCombat);
  const combatProjection = useMemo(
    () =>
      activeCombat
        ? projectCampaignCombatForViewer({
            combat: activeCombat,
            vision: save.activeCombatVision,
          })
        : null,
    [activeCombat, save.activeCombatVision],
  );
  const hiddenMonsterActing = currentActorIsHiddenMonster(activeCombat, combatProjection);

  const handlePresentingChange = useCallback((nextPresenting: boolean) => {
    setPresenting(nextPresenting);
    if (!nextPresenting) {
      setPreMoveExplored(null);
    }
  }, []);

  const projectLocalDisplayVision = useCallback(
    (displayCombat: CombatState) => {
      if (!save.activeCombatVision?.enabled) return null;
      const stepExplored =
        activeCombatScopeKey && preMoveExplored?.scopeKey === activeCombatScopeKey
          ? preMoveExplored.exploredByKey
          : save.activeCombatVision.exploredByKey;
      return projectCampaignCombatForViewer({
        combat: displayCombat,
        vision: {
          ...save.activeCombatVision,
          exploredByKey: stepExplored,
        },
      }).vision;
    },
    [save.activeCombatVision, activeCombatScopeKey, preMoveExplored],
  );

  useEffect(() => {
    if (!activeCombat || !monstersActing(activeCombat) || presenting) return;
    const delayMs = hiddenMonsterActing ? 180 : 700;
    const timer = window.setTimeout(() => {
      const latest = getClientCampaignSnapshot().save;
      if (latest.phase !== "combat" || !latest.activeCombat || !monstersActing(latest.activeCombat)) {
        return;
      }
      if (activeCombatScopeKey && latest.activeCombatVision?.enabled) {
        setPreMoveExplored({
          scopeKey: activeCombatScopeKey,
          exploredByKey: latest.activeCombatVision.exploredByKey,
        });
      }
      const nextCombat = stepMonsterAction(latest.activeCombat, {
        aooMode: "prompt",
        vision: latest.activeCombatVision,
      });
      commitCampaignSave(updateActiveCombat(latest, nextCombat));
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [
    activeCombat,
    activeCombatScopeKey,
    hiddenMonsterActing,
    presenting,
    getClientCampaignSnapshot,
    commitCampaignSave,
  ]);

  useEffect(() => {
    if (!nightCampCombat || !monstersActing(nightCampCombat)) return;
    const timer = window.setTimeout(() => {
      const latest = getClientCampaignSnapshot().save;
      const cur = latest.dynamicCamp?.nightCombat;
      if (latest.dynamicCamp?.phase !== "event_combat" || !cur || !monstersActing(cur)) return;
      const nextNight = stepMonsterAction(cur, {
        aooMode: "prompt",
        vision: latest.dynamicCamp.nightCombatVision,
      });
      commitCampaignSave(updateDynamicCampCombat(latest, nextNight));
    }, 550);
    return () => window.clearTimeout(timer);
  }, [nightCampCombat, getClientCampaignSnapshot, commitCampaignSave]);

  function handleAction(action: CombatAction) {
    const latest = getClientCampaignSnapshot().save;
    const combat = latest.activeCombat;
    if (latest.phase !== "combat" || !combat) return;
    const reacting =
      action.type === "aoo" ||
      action.type === "decline-aoo" ||
      action.type === "resolve-roll" ||
      action.type === "resolve-rolls-batch";
    if (monstersActing(combat) && !reacting) return;
    try {
      if (activeCombatScopeKey && latest.activeCombatVision?.enabled) {
        setPreMoveExplored({
          scopeKey: activeCombatScopeKey,
          exploredByKey: latest.activeCombatVision.exploredByKey,
        });
      }
      const nextCombat = latest.activeCombatVision?.enabled
        ? resolveCampaignActionWithFogBump({
            combat,
            action,
            vision: latest.activeCombatVision,
            applyOpts: {
              aooMode: "prompt",
              rollResolutionSource: "manual",
              nowMs: Date.now(),
            },
          }).combat
        : applyPlayerAction(combat, action, {
            autoMonsters: false,
            rollResolutionSource: "manual",
            nowMs: Date.now(),
          });
      commitCampaignSave(updateActiveCombat(latest, nextCombat));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ação ilegal");
    }
  }

  function handleExpirePendingRolls() {
    const latest = getClientCampaignSnapshot().save;
    const combat = latest.activeCombat;
    if (latest.phase !== "combat" || !combat) return;
    const exp = expirePendingRolls(combat, Date.now(), { aooMode: "prompt" });
    if (exp.changed) {
      commitCampaignSave(updateActiveCombat(latest, exp.combat));
    }
  }

  function handleToggleLight(heroId: string, itemId: HeroLightItemId, active: boolean) {
    try {
      const latest = getClientCampaignSnapshot().save;
      setPreMoveExplored(null);
      commitCampaignSave(toggleActiveCombatHeroLight(latest, heroId, itemId, active));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível alterar a luz.");
    }
  }

  function commitPartyChange(currentSave: typeof save, nextParty: CharacterBuild[]) {
    const companionState = selectStoryCompanionsForParty({
      previousCompanions: currentSave.companions,
      previousSources: currentSave.companionSources,
      nextParty,
      authorizedSources: accountCompanions,
    });
    commitCampaignSave(setCampaignParty(currentSave, nextParty, undefined, companionState));
  }

  function handleGenerateHero(classId: string) {
    if (partyLocked) return;
    setPartyNotice(null);
    const nextCounter = heroSeedCounter + 1;
    setHeroSeedCounter(nextCounter);
    const created = createCampaignPilotHero(classId, 700 + nextCounter * 37, settings.startingLevel);
    setExtraHeroes((current) => [...current, created]);
    if (save.party.length < MAX_PARTY_SIZE) {
      commitPartyChange(save, [...save.party, created]);
    }
  }

  function handleImportLegacyHero(hero: CharacterBuild) {
    if (partyLocked) return;
    setPartyNotice(null);
    if (save.party.length >= MAX_PARTY_SIZE) return;
    const cloned = cloneCharacterForCampaign(hero);
    if (save.party.some((existing) => existing.id === cloned.id)) return;
    setExtraHeroes((current) =>
      current.some((existing) => existing.id === cloned.id) ? current : [...current, cloned],
    );
    commitPartyChange(save, [...save.party, cloned]);
  }

  function handleToggleAccountHero(hero: CharacterBuild) {
    if (partyLocked) return;
    setPartyNotice(null);
    const copyId = campaignHeroCopyId(hero.id);
    if (save.party.some((existing) => existing.id === copyId)) {
      if (save.party.length <= 1) return;
      commitPartyChange(
        save,
        save.party.filter((existing) => existing.id !== copyId),
      );
      return;
    }
    if (save.party.length >= MAX_PARTY_SIZE) return;
    const cloned = cloneCharacterForCampaign(hero);
    commitPartyChange(save, [...save.party, cloned]);
  }

  function handleUseMyCharacters(heroes: CharacterBuild[]) {
    if (partyLocked || heroes.length === 0) return;
    setPartyNotice(null);
    const cloned = heroes.slice(0, MAX_PARTY_SIZE).map(cloneCharacterForCampaign);
    commitPartyChange(save, cloned);
  }

  function handleWizardComplete({
    build,
    savedToAccount,
  }: {
    build: CharacterBuild;
    savedToAccount: boolean;
  }) {
    const current = getClientCampaignSnapshot().save;
    const cloned = cloneCharacterForCampaign(build);
    setExtraHeroes((list) =>
      list.some((existing) => existing.id === cloned.id) ? list : [...list, cloned],
    );
    const lockedNow =
      hasJourneyProgress(current) || Boolean(current.settings && campaignSetupLocked(current));
    if (
      !lockedNow &&
      current.party.length < MAX_PARTY_SIZE &&
      !current.party.some((existing) => existing.id === cloned.id)
    ) {
      commitPartyChange(current, [...current.party, cloned]);
      setPartyNotice(
        savedToAccount
          ? `${build.name} foi salvo em Meus personagens e adicionado ao grupo da campanha.`
          : `${build.name} foi criado e adicionado ao grupo desta partida local.`,
      );
    } else {
      setPartyNotice(
        savedToAccount
          ? `${build.name} foi salvo em Meus personagens. Desmarque outro herói para incluí-lo no grupo (máximo ${MAX_PARTY_SIZE}).`
          : `${build.name} foi criado para esta partida. Desmarque outro herói para incluí-lo no grupo (máximo ${MAX_PARTY_SIZE}).`,
      );
    }
    setWizardOpen(false);
  }

  function handleStartOrContinueChapter(chapterId: string) {
    setError(null);
    if (!save.prologueCompleted) {
      commitCampaignSave(beginPrologue(prepareNewCampaign(save)));
      return;
    }
    commitCampaignSave(openChapterIntro(prepareNewCampaign(save), chapterId));
  }

  function enterCombatWithAuthorizedCompanions(chapterId: string, retry: boolean) {
    if (companionStartPending.current) return;
    setError(null);
    setPresenting(false);
    const initial = getClientCampaignSnapshot().save;
    if (initial.activeCombat?.status === "active") {
      if (!retry) commitCampaignSave(startChapterCombat(initial, chapterId));
      return;
    }
    if (retry && isDefeatedPostCombatSecondaryEncounter(initial)) {
      try {
        commitCampaignSave(
          restartChapterFromCheckpoint(initial, undefined, soloInteractiveRollsConfig()),
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : "Não foi possível reiniciar o combate.");
      }
      return;
    }
    const missing = initial.party.some(hero => Boolean(sourceCharacterIdFromStoryHeroId(hero.id)) &&
      !initial.companions?.some(comp => comp.ownerEntityId === hero.id));
    const enter = (sources: StoryAuthorizedCompanionSource[]) => {
      const current = getClientCampaignSnapshot().save;
      // A late fetch may not start a different chapter/scene or mutate an active combat.
      if (current.activeChapterId !== initial.activeChapterId || current.phase !== initial.phase ||
        journeyStage(current)?.id !== journeyStage(initial)?.id || current.activeCombat?.status === "active") return;
      const prepared = reconcileStorySaveCompanions(current, sources);
      const interactiveRolls = {
        enabled: true as const,
        defaultTimeoutMs: 10_000,
        nowMs: Date.now(),
      };
      commitCampaignSave(
        retry
          ? restartChapterFromCheckpoint(prepared, undefined, interactiveRolls)
          : startChapterCombat(prepared, chapterId, undefined, interactiveRolls),
      );
    };
    if (!missing || charactersAuthStatus === "guest") {
      try { enter(accountCompanions); } catch (err) {
        setError(err instanceof Error ? err.message : "Não foi possível iniciar o capítulo.");
      }
      return;
    }
    // The account roster and companion endpoint are fetched independently. Don't
    // let a fast click start a fight before the authorized companion fetch completes.
    companionStartPending.current = true;
    void fetchStoryAccountCompanions({ strict: true })
      .then(sources => { setAccountCompanions(sources); enter(sources); })
      .catch(err => setError(err instanceof Error ? err.message : "Não foi possível consultar os companheiros."))
      .finally(() => { companionStartPending.current = false; });
  }

  function handleStartCombat(chapterId: string) {
    enterCombatWithAuthorizedCompanions(chapterId, false);
  }

  function handleRestartCheckpoint() {
    enterCombatWithAuthorizedCompanions(save.activeChapterId, true);
  }

  function handleResetPilot() {
    setConfirmReset(false);
    setError(null);
    setPresenting(false);
    setExtraHeroes([]);
    resetCampaignStore();
  }

  function handleJourneyAction(transform: (current: typeof save) => typeof save) {
    try {
      setError(null);
      const current = getClientCampaignSnapshot().save;
      const next = transform(current);
      if (next !== current) {
        commitCampaignSave(next);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível continuar.");
    }
  }

  function handleApplyExplorationOutcome(targetId: string) {
    handleJourneyAction((current) => applyExplorationOutcome(current, { targetId }));
  }

  function handlePrepareAction(action: OutOfCombatActionInput) {
    try {
      setError(null);
      const current = getClientCampaignSnapshot().save;
      const result = executeOutOfCombatAction(current, action);
      commitCampaignSave(result.save);
      setPrepFeedback(result.summaryPt);
    } catch (err) {
      setPrepFeedback(null);
      setError(err instanceof Error ? err.message : "Não foi possível executar esta ação.");
    }
  }

  const soloCompanionReturnActions: PartyCompanionReturnActions = {
    onValidateLegacyDeath(payload) {
      if (!payload.explicitUserConfirmed) return;
      try {
        setError(null);
        const current = getClientCampaignSnapshot().save;
        const result = applyStoryLegacyDeathValidation({
          save: current,
          returnState: getEffectiveStoryCompanionReturnState(current),
          companionId: payload.companionId,
          ledgerKey: `solo:validate-legacy:${payload.companionId}:r${current.revision}`,
          validation: {
            deathAtElapsedSeconds: payload.deathAtElapsedSeconds,
            deathCause: payload.deathCause,
            bodyState: payload.bodyState,
            validatedBy: "owner",
            explicitUserConfirmed: true,
            ...(payload.notePt ? { notePt: payload.notePt } : {}),
          },
        });
        commitCampaignSave(result.save);
        setPrepFeedback(result.summaryPt);
      } catch (err) {
        setPrepFeedback(null);
        setError(
          err instanceof Error ? err.message : "Não foi possível validar os metadados da morte.",
        );
      }
    },
    onCastClericResurrection(payload) {
      try {
        setError(null);
        const current = getClientCampaignSnapshot().save;
        const result = executeStoryClericCompanionResurrection({
          save: current,
          returnState: getEffectiveStoryCompanionReturnState(current),
          companionId: payload.companionId,
          casterHeroId: payload.casterHeroId,
          spellId: payload.spellId,
          ...(payload.selectedSource ? { selectedSource: payload.selectedSource } : {}),
          ledgerKey: `solo:cleric-res:${payload.companionId}:${payload.spellId}:r${current.revision}`,
        });
        commitCampaignSave(result.save);
        setPrepFeedback(result.summaryPt);
      } catch (err) {
        setPrepFeedback(null);
        setError(err instanceof Error ? err.message : "Não foi possível conjurar a ressurreição.");
      }
    },
    onExecuteTempleService(payload) {
      try {
        setError(null);
        const current = getClientCampaignSnapshot().save;
        const result = executeStoryTempleCompanionService({
          save: current,
          returnState: getEffectiveStoryCompanionReturnState(current),
          companionId: payload.companionId,
          serviceKind: payload.serviceKind,
          paymentMode: payload.paymentMode,
          ledgerKey: `solo:temple:${payload.companionId}:${payload.serviceKind}:r${current.revision}`,
        });
        commitCampaignSave(result.save);
        setPrepFeedback(result.summaryPt);
      } catch (err) {
        setPrepFeedback(null);
        setError(err instanceof Error ? err.message : "Não foi possível contratar o serviço de templo.");
      }
    },
    onBuySanctuaryDiamond(payload) {
      try {
        setError(null);
        const current = getClientCampaignSnapshot().save;
        const result = executeSanctuaryDiamondPurchase({
          save: current,
          returnState: getEffectiveStoryCompanionReturnState(current),
          buyerHeroId: payload.buyerHeroId,
          diamondItemId: payload.diamondItemId,
          quantity: payload.quantity,
          ledgerKey: `solo:buy-diamond:${payload.buyerHeroId}:${payload.diamondItemId}:${payload.quantity}:r${current.revision}`,
        });
        commitCampaignSave(result.save);
        setPrepFeedback(result.summaryPt);
      } catch (err) {
        setPrepFeedback(null);
        setError(err instanceof Error ? err.message : "Não foi possível adquirir diamantes físicos.");
      }
    },
    onExecuteDruidRitual(payload) {
      if (!payload.confirmedSeparateNewAnimal) return;
      try {
        setError(null);
        const current = getClientCampaignSnapshot().save;
        const result = executeDruidReplacementRitual({
          save: current,
          returnState: getEffectiveStoryCompanionReturnState(current),
          request: {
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
            ledgerKey: `solo:druid-24h:${payload.companionId}:r${current.revision}`,
          },
        });
        commitCampaignSave(result.save);
        setPrepFeedback(result.summaryPt);
      } catch (err) {
        setPrepFeedback(null);
        setError(err instanceof Error ? err.message : "Não foi possível concluir o ritual de 24h.");
      }
    },
  };

  function handleSyncGrimoire(heroId: string, expectedSourceRevision: number) {
    try {
      const current = getClientCampaignSnapshot().save;
      const hero = current.party.find((h) => h.id === heroId);
      if (!hero) throw new Error("Herói não encontrado no grupo.");
      const sourceId = resolveAuthorizedGrimoireSourceId(current, hero);
      const sourceBuild = sourceId ? sourceCharactersById.get(sourceId) : undefined;
      if (!sourceBuild) {
        throw new Error("Ficha global autorizada não encontrada para este herói.");
      }
      const res = applyStoryGrimoirePrepSync(current, {
        heroId,
        sourceBuild,
        expectedSourceRevision,
      });
      if (res.applied) {
        commitCampaignSave(res.save);
      }
      setPrepFeedback(res.summaryPt);
      setError(null);
    } catch (err) {
      setPrepFeedback(null);
      setError(
        err instanceof Error ? err.message : "Não foi possível atualizar o preparo da ficha.",
      );
    }
  }

  function handleNightCampCombatAction(action: CombatAction) {
    const latest = getClientCampaignSnapshot().save;
    const cur = latest.dynamicCamp?.nightCombat;
    if (latest.dynamicCamp?.phase !== "event_combat" || !cur) return;
    const reacting =
      action.type === "aoo" ||
      action.type === "decline-aoo" ||
      action.type === "resolve-roll" ||
      action.type === "resolve-rolls-batch";
    if (monstersActing(cur) && !reacting) return;
    try {
      const nextCombat = latest.dynamicCamp.nightCombatVision?.enabled
        ? resolveCampaignActionWithFogBump({
            combat: cur,
            action,
            vision: latest.dynamicCamp.nightCombatVision,
            applyOpts: {
              aooMode: "prompt",
              rollResolutionSource: "manual",
              nowMs: Date.now(),
            },
          }).combat
        : applyPlayerAction(cur, action, {
            autoMonsters: false,
            rollResolutionSource: "manual",
            nowMs: Date.now(),
          });
      commitCampaignSave(updateDynamicCampCombat(latest, nextCombat));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ação ilegal");
    }
  }

  if (save.dynamicCamp) {
    return (
      <DynamicCampPanel
        mode="solo"
        save={save}
        camp={save.dynamicCamp}
        busy={monstersActing(nightCampCombat)}
        error={error}
        prepFeedback={prepFeedback}
        localCombatVision={nightCampProjection?.vision ?? null}
        localDisplayedNightCombat={nightCampProjection?.combat ?? nightCampCombat}
        currentActorHidden={Boolean(nightCampProjection?.currentActorHidden)}
        onUpdatePlan={(patch) =>
          handleJourneyAction((current) => updateDynamicCampPlan(current, patch))
        }
        onConfirmNight={() =>
          handleJourneyAction((current) =>
            confirmDynamicCampNight(current, undefined, {
              interactiveRolls: soloInteractiveRollsConfig(),
            }),
          )
        }
        onWatchCheck={(heroId, skillId) =>
          handleJourneyAction((current) =>
            resolveDynamicCampWatchCheck(current, {
              heroId,
              skillId,
              interactiveRolls: soloInteractiveRollsConfig(),
            }),
          )
        }
        onChooseResolution={(choiceId, heroId) =>
          handleJourneyAction((current) =>
            resolveDynamicCampChoice(current, {
              choiceId,
              heroId,
              interactiveRolls: soloInteractiveRollsConfig(),
            }),
          )
        }
        onResolveCampRoll={(req) =>
          handleJourneyAction((current) =>
            resolveDynamicCampPendingRoll(current, {
              rollRequestId: req.id,
              expectedRollVersion: req.version,
              isLocalSinglePlayer: true,
              source: "manual",
              nowMs: Date.now(),
              interactiveRolls: soloInteractiveRollsConfig(),
            }),
          )
        }
        onExpireCampRolls={() =>
          handleJourneyAction((current) => {
            const exp = expireDynamicCampPendingRolls(current, Date.now(), undefined, {
              interactiveRolls: soloInteractiveRollsConfig(),
            });
            return exp.changed ? exp.save : current;
          })
        }
        onNightCombatAction={handleNightCampCombatAction}
        onRetryNightCombat={() =>
          handleJourneyAction((current) =>
            retryDynamicCampCombat(current, undefined, {
              interactiveRolls: soloInteractiveRollsConfig(),
            }),
          )
        }
        onAcceptDefeat={() => handleJourneyAction(acceptDynamicCampDefeat)}
        onResumeRest={() =>
          handleJourneyAction((current) =>
            resumeDynamicCampRest(current, undefined, {
              interactiveRolls: soloInteractiveRollsConfig(),
            }),
          )
        }
        onCloseCamp={() => handleJourneyAction(closeDynamicCamp)}
        onPrepareAction={handlePrepareAction}
        companionReturnActions={soloCompanionReturnActions}
        grimoireSyncPreviews={grimoireSyncPreviews}
        onSyncGrimoire={handleSyncGrimoire}
        onRefreshGrimoirePreview={() => void refreshCharacters()}
      />
    );
  }

  function handleJourneyEquipment(heroId: string, command: CampaignEquipmentCommand) {
    const next = changeJourneyEquipment(getClientCampaignSnapshot().save, heroId, command);
    commitCampaignSave(next);
    setError(null);
    return next.party.find((item) => item.id === heroId);
  }

  function handleJourneyToken(heroId: string, tokenId: string) {
    const next = changeJourneyToken(getClientCampaignSnapshot().save, heroId, tokenId);
    commitCampaignSave(next);
    setError(null);
    return next.party.find((item) => item.id === heroId);
  }

  if (save.phase === "chapter_scene" && stage?.kind === "camp" && save.activeCamp) {
    return (
      <CampaignCampScene
        mode="solo"
        chapter={activeChapter}
        stage={stage}
        camp={save.activeCamp}
        party={save.party}
        companions={save.companions}
        error={error}
        exitLabel={onSelectSave ? "Partidas" : "Campanha"}
        onExit={onSelectSave ?? (() => commitCampaignSave(returnToCampaignOverview(save)))}
        onMoveHero={(heroId, destination) =>
          handleJourneyAction((current) => moveHeroInCamp(current, heroId, destination))
        }
        onSetStance={(heroId, stance) =>
          handleJourneyAction((current) => setHeroStanceInCamp(current, heroId, stance))
        }
        onToggleLight={(heroId, itemId, active) =>
          handleJourneyAction((current) => toggleHeroLightInCamp(current, heroId, itemId, active))
        }
        onStartNightWatch={() => handleJourneyAction(startCampNightWatch)}
        onPerceive={(input) =>
          handleJourneyAction((current) => resolveCampPerception(current, input))
        }
        onIgnoreCue={() => handleJourneyAction(ignoreCampCueToAmbush)}
        onStartCombat={() => handleStartCombat(activeChapter.id)}
        onEvade={() => handleJourneyAction(evadeCampEncounter)}
      />
    );
  }

  if (save.phase === "chapter_scene" && stage && progress) {
    return <CampaignJourneyPanel
      chapter={activeChapter} stage={stage} progress={progress} save={save} error={error}
      onAdvance={() => handleJourneyAction(stage.kind === "ending" ? finishJourney : advanceJourneyScene)}
      onChoice={(id) => handleJourneyAction((current) => chooseJourneyOption(current, id))}
      onCombat={() => handleStartCombat(activeChapter.id)}
      onSkip={() => handleJourneyAction(skipOptionalEncounter)}
      onOverview={() => commitCampaignSave(returnToCampaignOverview(save))}
      onEquipment={handleJourneyEquipment}
      onToken={handleJourneyToken}
      onExploreCommit={handleJourneyAction}
      onApplyExplorationOutcome={handleApplyExplorationOutcome}
      onPrepareAction={handlePrepareAction}
      companionReturnActions={soloCompanionReturnActions}
      prepFeedback={prepFeedback}
      grimoireSyncPreviews={grimoireSyncPreviews}
      onSyncGrimoire={handleSyncGrimoire}
      onRefreshGrimoirePreview={() => void refreshCharacters()}
      onOpenCamp={campEligibility.allowed ? () => handleJourneyAction(openDynamicCamp) : undefined}
      campDisabledReason={campEligibility.allowed ? null : campEligibility.reasonIfBlockedPt}
    />;
  }

  if (save.phase === "chapter_complete" && activeChapter.journey && progress?.completed) {
    return <CampaignJourneySummary chapter={activeChapter} progress={progress} save={save} error={error}
      onOverview={() => commitCampaignSave(returnToCampaignOverview(save))} onEquipment={handleJourneyEquipment} onToken={handleJourneyToken} onNext={handleStartOrContinueChapter} />;
  }

  // Fase: Prólogo
  if (save.phase === "prologue") {
    return (
      <StoryVideoPlayer
        media={CAMPAIGN_VALDORIA.prologue}
        skipLabel="Pular prólogo"
        primaryActionLabel="Continuar para o Capítulo 1"
        onSkip={() => commitCampaignSave(completePrologue(save))}
        onPrimaryAction={() => commitCampaignSave(completePrologue(save))}
        onBack={() => commitCampaignSave(returnToCampaignOverview(save))}
      />
    );
  }

  // Fase: Introdução do Capítulo 1
  if (save.phase === "chapter_intro" && activeChapter.introScene && activeChapter.encounter) {
    const alreadyDone = save.completedChapterIds.includes(activeChapter.id);
    return (
      <StoryVideoPlayer
        media={activeChapter.introScene}
        skipLabel="Pular introdução"
        primaryActionLabel={alreadyDone ? "Rejogar combate (Capítulo 1)" : "Iniciar combate"}
        onSkip={() => handleStartCombat(activeChapter.id)}
        onPrimaryAction={() => handleStartCombat(activeChapter.id)}
        onBack={() => commitCampaignSave(returnToCampaignOverview(save))}
        metaSlot={
          <div className="space-y-3 rounded-2xl border border-[#d4a054]/25 bg-[#1a120e] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs uppercase tracking-[0.22em] text-[#c45c26]">
                Briefing tático · Piloto Local
              </p>
              <button
                type="button"
                onClick={() => commitCampaignSave(beginPrologue(prepareNewCampaign(save)))}
                className="text-xs text-[#d4a054] underline decoration-[#d4a054]/50 hover:text-[#f3e6d0]"
              >
                Rever prólogo
              </button>
            </div>
            <p className="text-sm text-[#f3e6d0]">
              <strong className="text-[#d4a054]">Objetivo:</strong> {activeChapter.encounter.objective}
            </p>
            <div className="grid gap-3 text-xs text-[#b9a48a] sm:grid-cols-2">
              <div className="rounded-xl border border-[#3a2a1c] bg-[#221812] p-3">
                <p className="font-medium text-[#d4a054]">Grupo selecionado ({save.party.length})</p>
                <p className="mt-1 text-[#f3e6d0]">
                  {save.party.map((hero) => `${hero.name} (nv ${hero.level})`).join(" · ")}
                </p>
              </div>
              <div className="rounded-xl border border-[#3a2a1c] bg-[#221812] p-3">
                <p className="font-medium text-[#d4a054]">Ameaça estimada</p>
                <p className="mt-1 text-[#f3e6d0]">{encounterPreview.summaryLabel}</p>
                <p className="mt-0.5">{encounterPreview.difficultyLabel}</p>
              </div>
            </div>
            {alreadyDone && (
              <p className="rounded-lg border border-[#d4a054]/30 bg-[#241911] px-3 py-2 text-xs text-[#d4a054]">
                Capítulo 1 já concluído neste piloto. Você pode rejogar o combate a partir do checkpoint,
                sem gerar recompensas duplicadas.
              </p>
            )}
            {error && <p className="text-xs text-[#e08a7a]">{error}</p>}
            <PartyResourcesPanel
              save={save}
              compact
              lastFeedback={prepFeedback}
              error={error}
              onPrepareAction={handlePrepareAction}
              companionReturnActions={soloCompanionReturnActions}
              grimoireSyncPreviews={grimoireSyncPreviews}
              onSyncGrimoire={handleSyncGrimoire}
              onRefreshGrimoirePreview={() => void refreshCharacters()}
              onOpenCamp={campEligibility.allowed ? () => handleJourneyAction(openDynamicCamp) : undefined}
              campDisabledReason={campEligibility.allowed ? null : campEligibility.reasonIfBlockedPt}
            />
            {save.settings && (
              <CampaignInventory
                party={save.party}
                onChange={handleJourneyEquipment}
                onChangeToken={handleJourneyToken}
              />
            )}
          </div>
        }
      />
    );
  }

  // Fase: Combate Tático
  if (save.phase === "combat" && activeCombat) {
    const displayedCombat = combatProjection?.combat ?? activeCombat;
    const combatVision = combatProjection?.vision ?? null;
    const fogActive = Boolean(combatVision?.enabled);
    const monsters = displayedCombat.combatants.filter((c) => c.team === "monsters");
    const aliveMonsters = monsters.filter((m) => !isOutOfFight(m)).length;
    const isMimicActive = isActivePostCombatSecondaryEncounter(save);
    const isMimicDefeated = isDefeatedPostCombatSecondaryEncounter(save);
    const isMimicEncounter = isMimicActive || isMimicDefeated;
    const currentEncounterId = resolveCurrentEncounterId(save);
    const canExploreEncounter = hasPostCombatExplorationSpec(currentEncounterId);
    const isExploringPostCombat = Boolean(
      !isMimicEncounter &&
        activeCombat.status === "party_won" &&
        save.postCombat?.active &&
        canExploreEncounter,
    );
    const victoryDamage =
      activeCombat.status === "party_won"
        ? tallyDamage(
            activeCombat.log,
            save.party.map((h) => h.id),
            activeCombat.combatants,
          )
        : undefined;
    const activeExploreHeroId =
      (exploreHeroId && save.party.some((h) => h.id === exploreHeroId)
        ? exploreHeroId
        : save.party[0]?.id) ?? "";
    const activePartyHero = (() => {
      if (isExploringPostCombat) {
        return save.party.find((h) => h.id === activeExploreHeroId) ?? save.party[0] ?? null;
      }
      if (activeCombat.status !== "active") return null;
      const cur =
        activeCombat.initiative.length > 0 ? currentActor(activeCombat) : null;
      if (cur && cur.team === "party") {
        return save.party.find((h) => h.id === cur.id) ?? null;
      }
      return save.party.find((h) => {
        const unit = activeCombat.combatants.find((c) => c.id === h.id);
        return unit && !isOutOfFight(unit);
      }) ?? null;
    })();
    const activeLightIds = activePartyHero
      ? new Set(getHeroActiveLightIds(save.activeCombatVision, activePartyHero.id))
      : new Set<HeroLightItemId>();
    const brenaLentTorch = Boolean(
      save.journeys?.[activeChapter.id]?.events.includes("bridge-brena-torch-lent"),
    );
    const lightItems =
      fogActive && activePartyHero
        ? heroOwnedLightItems(activePartyHero).map((item) => ({
            ...item,
            active: activeLightIds.has(item.id),
            title:
              item.id === "torch" && brenaLentTorch
                ? `Tocha emprestada por Brena na mochila de ${activePartyHero.name}`
                : `${item.label} na mochila de ${activePartyHero.name}`,
          }))
        : [];
    const activePartyLights = fogActive
      ? save.party.flatMap((hero) =>
          getHeroActiveLightIds(save.activeCombatVision, hero.id).map((itemId) => ({
            heroName: hero.name,
            label: LIGHT_SOURCE_PRESETS[itemId].label,
          })),
        )
      : [];
    const carrierWithoutActiveLight =
      fogActive && activePartyLights.length === 0
        ? save.party.find((hero) => heroOwnedLightItems(hero).length > 0) ?? null
        : null;
    const lightStatusText = !fogActive
      ? null
      : activePartyLights.length === 1
        ? `🔥 ${activePartyLights[0]!.label} ativa com ${activePartyLights[0]!.heroName}`
        : activePartyLights.length > 1
          ? `🔥 Luz ativa: ${activePartyLights.map((entry) => `${entry.label} (${entry.heroName})`).join(", ")}`
          : carrierWithoutActiveLight
            ? `${heroOwnedLightItems(carrierWithoutActiveLight)[0]!.label} apagada com ${carrierWithoutActiveLight.name}`
            : null;
    const postCombatMarkers = isExploringPostCombat ? buildPostCombatMarkers(save) : [];
    const postCombatLiveCue = isExploringPostCombat
      ? buildPostCombatLiveCue(save.postCombat?.activeCue)
      : null;

    const handlePostCombatMove = (heroId: string, destination: Position) => {
      try {
        const latest = getClientCampaignSnapshot().save;
        commitCampaignSave(moveHeroInPostCombat(latest, heroId, destination));
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Não foi possível mover para lá.");
      }
    };
    const handlePostCombatSense = (heroId: string, sense: PostCombatSense, choiceId?: string) => {
      try {
        const latest = getClientCampaignSnapshot().save;
        commitCampaignSave(reactToPostCombatSense(latest, heroId, sense, choiceId));
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Não foi possível registrar percepção.");
      }
    };
    const handlePostCombatSearch = (heroId: string) => {
      try {
        const latest = getClientCampaignSnapshot().save;
        commitCampaignSave(searchAreaInPostCombat(latest, heroId));
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Não foi possível procurar.");
      }
    };
    const handlePostCombatInteract = (heroId: string, targetId: string) => {
      try {
        const latest = getClientCampaignSnapshot().save;
        const next = interactInPostCombat(latest, heroId, targetId, undefined, {
          interactiveRolls: soloInteractiveRollsConfig(),
        });
        commitCampaignSave(next);
        if (isActivePostCombatSecondaryEncounter(next)) {
          setPresenting(false);
          if (typeof Audio !== "undefined") {
            const audio = new Audio("/audio/cues/chest-lid-creak.mp3");
            audio.volume = 0.72;
            void audio.play().catch(() => {});
          }
        }
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Aproxime-se para inspecionar.");
      }
    };
    const handleClickMarker = (markerId: string) => {
      if (!save.postCombat?.active) return;
      const spec = getPostCombatSpec(save.postCombat.encounterId, displayedCombat.map);
      const item = spec.interactables.find((i) => i.id === markerId);
      const unit = displayedCombat.combatants.find((c) => c.id === activeExploreHeroId);
      if (!item || !unit) return;
      if (chebyshevSquares(unit.position, item.position) <= 2) {
        handlePostCombatInteract(activeExploreHeroId, markerId);
      } else {
        handlePostCombatMove(activeExploreHeroId, item.position);
      }
    };
    const activeEncounterStage =
      stage?.kind === "encounter" || stage?.kind === "camp" ? stage : undefined;
    const finishEncounter = () =>
      activeEncounterStage
        ? handleJourneyAction(advanceJourneyEncounter)
        : commitCampaignSave(finishChapterScreen(save));

    return (
      <>
        {error && (
          <div className="fixed bottom-28 left-1/2 z-[60] -translate-x-1/2 rounded-full border border-[#e08a7a]/50 bg-[#2a1210]/95 px-4 py-1.5 text-xs text-[#f3d4ce] shadow-xl">
            {error}
          </div>
        )}
        <ArenaClient
          key={activeCombatScopeKey ?? activeChapter.id}
          sheetContext="story-combat"
          title={
            isMimicEncounter
              ? CH05_STRONGBOX_MIMIC_TITLE
              : activeEncounterStage
                ? activeEncounterStage.encounter.title
                : activeChapter.encounter?.title ?? activeChapter.title
          }
          combat={displayedCombat}
          vision={combatVision}
          projectLocalDisplayVision={fogActive ? projectLocalDisplayVision : undefined}
          lightItems={lightItems}
          lightStatusText={lightStatusText}
          onToggleLight={
            activePartyHero
              ? (itemId, active) => handleToggleLight(activePartyHero.id, itemId, active)
              : undefined
          }
          currentActorHidden={Boolean(combatProjection?.currentActorHidden)}
          turnBannerOverride={
            isExploringPostCombat ||
            activeCombat.status === "party_won" ||
            (isMimicActive && isInitiativePending(activeCombat))
              ? null
              : hiddenMonsterActing
                ? "Movimento nas sombras..."
                : undefined
          }
          postCombatMode={
            isExploringPostCombat && !presenting && save.postCombat
              ? {
                  activeHeroId: activeExploreHeroId,
                  markers: postCombatMarkers,
                  liveCue: postCombatLiveCue,
                  onMoveHero: handlePostCombatMove,
                  onClickMarker: handleClickMarker,
                  onSelectHero: setExploreHeroId,
                  bar: (
                    <PostCombatBar
                      save={save}
                      combat={displayedCombat}
                      postCombat={save.postCombat}
                      builds={save.party}
                      activeHeroId={activeExploreHeroId}
                      onSelectHero={setExploreHeroId}
                      canSwitchHero
                      onSense={handlePostCombatSense}
                      onSearch={handlePostCombatSearch}
                      onInteract={handlePostCombatInteract}
                      onPrepareAction={handlePrepareAction}
                      companionReturnActions={soloCompanionReturnActions}
                      prepFeedback={prepFeedback}
                      prepError={error}
                      onOpenCamp={
                        campEligibility.allowed
                          ? () => handleJourneyAction(openDynamicCamp)
                          : undefined
                      }
                    />
                  ),
                }
              : null
          }
          scenePreset={
            activeChapter.id === FIRST_CHAPTER_ID
              ? "valdoria-caravan"
              : stage?.kind === "camp"
                ? "camp-night"
                : campaignBattlePreset(activeEncounterStage?.encounter.id)
          }
          builds={save.party}
          stage={activeChapter.number}
          canControl={(id) =>
            (!busy || hasBlockingPendingRolls(activeCombat)) &&
            isPlayerControlledStoryCombatant(activeCombat, save.party, id)
          }
          busy={busy}
          onAction={handleAction}
          onExpirePendingRolls={handleExpirePendingRolls}
          canEditBuild={() => false}
          onPresentingChange={handlePresentingChange}
          accessibleTargets
          shell={{
            exitLabel: onSelectSave ? "Partidas" : "Campanha",
            onExit: onSelectSave ?? (() => commitCampaignSave(returnToCampaignOverview(save))),
            stageLabel: `Cap. ${activeChapter.number} · ${activeChapter.title}`,
            badge: isMimicEncounter
              ? "Modo História · Emboscada do Cofre"
              : isExploringPostCombat
                ? "Exploração Livre · Masmorra"
                : "Modo História · Piloto Local",
          }}
          topBanner={
            activeCombat.status === "party_won" ? (
              <CampaignVictoryNotice
                chapter={activeChapter}
                save={save}
                combat={activeCombat}
                builds={save.party}
                presenting={presenting}
                encounterStage={activeEncounterStage}
                exploring={isExploringPostCombat}
                currentDamage={victoryDamage}
                accumulatedDamage={victoryDamage}
                onExploreDungeon={
                  !isExploringPostCombat && canExploreEncounter
                    ? () => handleJourneyAction(beginPostCombatExploration)
                    : undefined
                }
                onCompleteChapter={finishEncounter}
                onReturnOverview={() => commitCampaignSave(returnToCampaignOverview(save))}
                onPrepareAction={!isExploringPostCombat ? handlePrepareAction : undefined}
                companionReturnActions={
                  !isExploringPostCombat ? soloCompanionReturnActions : undefined
                }
                onOpenCamp={
                  !isExploringPostCombat && campEligibility.allowed
                    ? () => handleJourneyAction(openDynamicCamp)
                    : undefined
                }
                prepFeedback={prepFeedback}
                prepError={error}
              />
            ) : isMimicActive ? (
              <div
                data-testid="combat-objective-banner"
                role="status"
                aria-live="polite"
                className="max-w-full break-words rounded-xl border border-[#e08a7a]/60 bg-[#26120e]/95 px-3 py-1.5 text-center text-[12px] leading-snug text-[#ffe8df] shadow-lg backdrop-blur-sm sm:max-w-[min(100%,36rem)] sm:px-4 sm:text-sm sm:leading-5"
              >
                <span className="font-semibold text-[#f09b6c]">Emboscada!</span>{" "}
                <span className="font-semibold text-[#d4a054]">Objetivo:</span>{" "}
                {CH05_STRONGBOX_MIMIC_OBJECTIVE} ·{" "}
                <span className="text-[#e6d7be]">
                  {fogActive
                    ? aliveMonsters > 0
                      ? `${aliveMonsters} ${aliveMonsters === 1 ? "inimigo à vista" : "inimigos à vista"}`
                      : "Área sob neblina"
                    : `${aliveMonsters}/${monsters.length} restantes`}
                </span>
              </div>
            ) : (
              <div
                data-testid="combat-objective-banner"
                className="max-w-full break-words rounded-xl border border-[#d4a054]/45 bg-[#1a120e]/95 px-3 py-1.5 text-center text-[12px] leading-snug text-[#f3e6d0] shadow-lg backdrop-blur-sm sm:max-w-[min(100%,36rem)] sm:px-4 sm:text-sm sm:leading-5"
              >
                <span className="font-semibold text-[#d4a054]">Objetivo:</span> {activeEncounterStage ? activeEncounterStage.encounter.objective : "Derrote os lobos e resgate o sobrevivente"} ·{" "}
                <span className="text-[#e6d7be]">
                  {fogActive
                    ? aliveMonsters > 0
                      ? `${aliveMonsters} ${aliveMonsters === 1 ? "inimigo à vista" : "inimigos à vista"}`
                      : "Área sob neblina"
                    : `${aliveMonsters}/${monsters.length} restantes`}
                </span>
              </div>
            )
          }
          topNotice={
            activeCombat.status === "active" && activeCombatGrimoireNotices.length > 0 ? (
              <CombatGrimoireNoticeBanner
                notices={activeCombatGrimoireNotices}
                scopeKey={activeCombatScopeKey}
              />
            ) : undefined
          }
          renderEndOverlay={({ combat, presenting: isPresenting, currentDamage, accumulatedDamage }) =>
            combat.status === "party_won" ? null : (
              <CampaignEndOverlay
                chapter={activeChapter}
                save={save}
                combat={combat}
                builds={save.party}
                currentDamage={currentDamage}
                accumulatedDamage={accumulatedDamage}
                presenting={isPresenting}
                encounterStage={activeEncounterStage}
                onSkipOptional={() => handleJourneyAction(skipOptionalEncounter)}
                onCompleteChapter={finishEncounter}
                onRestartCheckpoint={handleRestartCheckpoint}
                onReturnOverview={() => commitCampaignSave(returnToCampaignOverview(save))}
                onPrepareAction={handlePrepareAction}
                companionReturnActions={soloCompanionReturnActions}
                onOpenCamp={
                  campEligibility.allowed
                    ? () => handleJourneyAction(openDynamicCamp)
                    : undefined
                }
                prepFeedback={prepFeedback}
                prepError={error}
              />
            )
          }
        />
      </>
    );
  }

  // Fase: Encerramento do Capítulo 1 + Próximo Capítulo Bloqueado
  if (save.phase === "chapter_complete" && activeChapter.victoryResolution) {
    const resolution = activeChapter.victoryResolution;
    const reward = save.claimedRewards[activeChapter.id];
    const rewardNewlyGranted = save.lastEncounterSummary?.rewardNewlyGranted ?? false;

    return (
      <main className="mx-auto flex max-w-4xl flex-col gap-6 px-4 py-10 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#d4a054]/30 bg-[#221812] px-4 py-3 text-xs text-[#d4a054]">
          <span>Modo História · Piloto Local (schema v{CAMPAIGN_SAVE_VERSION})</span>
          <span>Progresso isolado · Fichas globais intactas</span>
        </div>

        <article className="overflow-hidden rounded-2xl border border-[#d4a054]/35 bg-[#221812] shadow-2xl">
          {activeChapter.posterUrl && (
            <div className="relative aspect-[21/9] w-full bg-[#120d0a]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={activeChapter.posterUrl}
                alt={`Conclusão do Capítulo ${activeChapter.number}: ${activeChapter.title}`}
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#221812] via-[#221812]/35 to-transparent" />
              <div className="absolute bottom-4 left-5 right-5">
                <p className="text-xs uppercase tracking-[0.24em] text-[#9de6b1]">
                  Capítulo {activeChapter.number} concluído
                </p>
                <h1 className="mt-1 text-2xl font-semibold text-[#f3e6d0] sm:text-3xl">
                  {resolution.headline}
                </h1>
              </div>
            </div>
          )}

          <div className="space-y-5 p-6">
            <div className="space-y-3 rounded-xl border border-[#d4a054]/25 bg-[#1a120e] p-4">
              <p className="text-xs uppercase tracking-[0.2em] text-[#c45c26]">
                {resolution.survivorName} · {resolution.survivorRole}
              </p>
              <blockquote className="border-l-2 border-[#d4a054] pl-3 text-base italic leading-7 text-[#f3e6d0]">
                {resolution.survivorQuote}
              </blockquote>
            </div>

            <div className="space-y-3 text-sm leading-7 text-[#e6d7be] sm:text-base">
              {resolution.prose.map((paragraph, index) => (
                <p key={index}>{paragraph}</p>
              ))}
            </div>

            {reward && (
              <div className="rounded-xl border border-[#3a2a1c] bg-[#140f0c] p-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-[#d4a054]">{reward.milestoneTitle}</p>
                  <span className="rounded-full bg-[#3a2a1c] px-2.5 py-0.5 text-[11px] text-[#e6d7be]">
                    {rewardNewlyGranted
                      ? "Marco registrado uma única vez"
                      : "Já registrado anteriormente (sem duplicação)"}
                  </span>
                </div>
                <p className="mt-2 text-[#f3e6d0]">
                  +{reward.appliedXpEach ?? reward.storyXpEach} XP {reward.appliedXpEach !== undefined ? "aplicado às fichas locais" : "narrativo (isolado do piloto)"} ·{" "}
                  {reward.clueItems.join(" · ")}
                </p>
                <p className="mt-1 text-[#8f7b65]">
                  Personagens globais da Arena e do Lobby não recebem XP nem itens deste piloto.
                </p>
              </div>
            )}
          </div>
        </article>

        <CampaignExploration
          save={save}
          onCommit={handleJourneyAction}
          onApplyOutcome={handleApplyExplorationOutcome}
        />

        {save.settings && (
          <CampaignInventory
            party={save.party}
            onChange={handleJourneyEquipment}
            onChangeToken={handleJourneyToken}
          />
        )}
        {/* Próximo capítulo bloqueado (Capítulo 2) */}
        {nextChapter && (
          <section
            aria-label={nextAvailable ? "Próximo capítulo disponível" : "Próximo capítulo bloqueado"}
            className="rounded-2xl border border-[#d4a054]/40 bg-[#1a120e] p-6"
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-2">
                <span className="inline-block rounded-full bg-[#3a2a1c] px-3 py-1 text-xs font-medium text-[#d4a054]">
                  {nextAvailable ? "Próximo capítulo · Disponível" : "Próximo capítulo · Bloqueado no piloto"}
                </span>
                <h2 className="text-xl font-semibold text-[#f3e6d0]">
                  Capítulo {nextChapter.number}: {nextChapter.title}
                </h2>
                <p className="text-sm leading-6 text-[#b9a48a]">{nextChapter.summary}</p>
                <p className="text-xs text-[#d4a054]">Pista atual: {resolution.nextHook}</p>
                {nextChapter.lockReason && (
                  <p className="text-xs text-[#8f7b65]">{nextChapter.lockReason}</p>
                )}
              </div>
              <button
                type="button"
                disabled={!nextAvailable}
                onClick={() => handleStartOrContinueChapter(nextChapter.id)}
                className={nextAvailable ? "shrink-0 rounded-full bg-[#c45c26] px-5 py-2.5 text-sm text-white" : "shrink-0 cursor-not-allowed rounded-full border border-[#3a2a1c] bg-[#140f0c] px-5 py-2.5 text-sm text-[#8f7b65]"}
              >
                {nextAvailable ? `Jogar Capítulo ${nextChapter.number}` : `Capítulo ${nextChapter.number} bloqueado`}
              </button>
            </div>
          </section>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => commitCampaignSave(returnToCampaignOverview(save))}
            className="rounded-full bg-[#c45c26] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#d46b2c]"
          >
            Voltar ao mapa da campanha
          </button>
          {!save.settings && <button
            type="button"
            onClick={handleRestartCheckpoint}
            className="rounded-full border border-[#d4a054]/40 bg-[#221812] px-5 py-2.5 text-sm text-[#d4a054] hover:border-[#d4a054]"
          >
            Rejogar Capítulo 1 (sem recompensas duplicadas)
          </button>}
        </div>
      </main>
    );
  }

  // Fase: Visão geral / Hub da campanha
  if (wizardOpen && !partyLocked) {
    return (
      <main className="mx-auto max-w-6xl px-2 py-4 sm:px-4">
        <CharacterWizard
          initialLevel={settings.startingLevel}
          submitLabel="Salvar e adicionar à campanha"
          allowLocalFallback
          contextHint={
            charactersAuthStatus === "guest"
              ? "Sem conta conectada: o herói será criado para esta partida local. Entre na sua conta para salvá-lo também em Meus personagens."
              : "O herói será salvo em Meus personagens e copiado de forma isolada para esta campanha."
          }
          onCancel={() => setWizardOpen(false)}
          onComplete={handleWizardComplete}
        />
      </main>
    );
  }

  const hasActiveCombat = Boolean(save.activeCombat && save.activeCombat.status === "active");
  const hasPostCombatExploration = Boolean(
    save.activeCombat?.status === "party_won" && save.postCombat?.active,
  );
  const ch1Completed = save.completedChapterIds.includes(FIRST_CHAPTER_ID);

  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-8 sm:px-6 sm:py-10">
      {/* Banner explícito de Modo Piloto Local */}
      <aside
        aria-label="Aviso de modo piloto local"
        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#d4a054]/30 bg-[#1f1611] px-4 py-3 text-xs text-[#e6d7be]"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-[#c45c26]/25 px-2.5 py-0.5 font-semibold text-[#f09b6c]">
            Piloto Local · Hotseat
          </span>
          <span>
            Progresso salvo localmente neste navegador (schema v{CAMPAIGN_SAVE_VERSION} · rev{" "}
            {save.revision}). Não altera XP, ouro ou inventário de personagens globais.
          </span>
        </div>

        <div className="flex items-center gap-2">
          {onSelectSave ? (
            <button type="button" onClick={onSelectSave} className="rounded-full border border-[#d4a054]/40 px-3 py-1 text-[#d4a054]">Voltar às partidas</button>
          ) : !confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="rounded-full border border-[#3a2a1c] bg-[#140f0c] px-3 py-1 text-xs text-[#b9a48a] hover:border-[#c45c26] hover:text-[#f3e6d0]"
            >
              Reiniciar piloto
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <span className="text-[#e08a7a]">Apagar save deste piloto?</span>
              <button
                type="button"
                onClick={handleResetPilot}
                className="rounded-full bg-[#8a2a1c] px-3 py-1 text-xs font-medium text-white"
              >
                Confirmar
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="rounded-full bg-[#3a2a1c] px-3 py-1 text-xs text-[#f3e6d0]"
              >
                Cancelar
              </button>
            </div>
          )}
        </div>
      </aside>

      {snapshot.warning && (
        <p
          role="status"
          className="rounded-xl border border-[#d4a054]/30 bg-[#2a1d14] px-4 py-2.5 text-xs text-[#f0c36a]"
        >
          {snapshot.warning}
        </p>
      )}

      {/* Capa e Título da Campanha */}
      <section className="overflow-hidden rounded-3xl border border-[#d4a054]/30 bg-[#1a120e] shadow-2xl">
        <div className="grid gap-0 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          <div className="relative min-h-[240px] bg-[#0e0a08] sm:min-h-[320px]">
            {!coverFailed ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={CAMPAIGN_VALDORIA.coverUrl}
                alt={`Capa da campanha ${CAMPAIGN_VALDORIA.title}`}
                onError={() => setCoverFailed(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full min-h-[240px] items-center justify-center bg-gradient-to-br from-[#2a1b12] to-[#120c09] p-6 text-center text-sm text-[#d4a054]">
                O Último Sino de Valdória
              </div>
            )}
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#1a120e] via-transparent to-transparent lg:bg-gradient-to-r lg:from-transparent lg:to-[#1a120e]" />
          </div>

          <div className="flex flex-col justify-between gap-6 p-6 sm:p-8">
            <div className="space-y-3">
              <p className="text-xs uppercase tracking-[0.28em] text-[#c45c26]">
                {CAMPAIGN_VALDORIA.subtitle}
              </p>
              <h1 className="text-3xl font-semibold leading-tight text-[#f3e6d0] sm:text-4xl">
                {CAMPAIGN_VALDORIA.title}
              </h1>
              <p className="text-base font-medium text-[#d4a054]">{CAMPAIGN_VALDORIA.tagline}</p>
              <div className="space-y-2.5 pt-1 text-sm leading-6 text-[#b9a48a]">
                {CAMPAIGN_VALDORIA.loreSummary.map((paragraph, index) => (
                  <p key={index}>{paragraph}</p>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => commitCampaignSave(resumeCampaignProgress(prepareNewCampaign(save)))}
                className="rounded-full bg-[#c45c26] px-6 py-3 text-sm font-semibold text-white hover:bg-[#d46b2c]"
              >
                {latest
                  ? latest.completed ? `Ver desfecho do Capítulo ${getCampaignChapter(latest.chapterId)?.number}` : `Retomar Capítulo ${getCampaignChapter(latest.chapterId)?.number}`
                  : hasActiveCombat
                    ? `Retomar Capítulo 1 (Rodada ${save.activeCombat!.round})`
                  : hasPostCombatExploration
                    ? "Retomar exploração (Capítulo 1)"
                  : ch1Completed
                    ? "Ver desfecho do Capítulo 1"
                    : save.prologueCompleted
                      ? "Continuar para o Capítulo 1"
                      : "Iniciar Campanha (Prólogo)"}
              </button>

              <button
                type="button"
                disabled={journeyLocked || Boolean(save.settings && save.checkpoint)}
                onClick={() => commitCampaignSave(beginPrologue(prepareNewCampaign(save)))}
                className="rounded-full border border-[#d4a054]/40 bg-[#221812] px-5 py-3 text-sm text-[#d4a054] hover:border-[#d4a054]"
              >
                {save.prologueCompleted ? "Rever prólogo" : "Assistir prólogo"}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Seleção de Grupo */}
      <PartySelector
        locked={partyLocked}
        settings={settings}
        setupLocked={setupLocked}
        onSettings={value=>handleJourneyAction(current=>configureCampaign(current,value))}
        roster={roster}
        accountCharacters={accountCharacters}
        accountCompanions={accountCompanions}
        localCustomHeroes={localCustomHeroes}
        authStatus={charactersAuthStatus}
        legacyRoster={legacyRoster}
        selectedParty={save.party}
        notice={partyNotice}
        encounterPreview={{
          summaryLabel: encounterPreview.summaryLabel,
          difficultyLabel: encounterPreview.difficultyLabel,
        }}
        onChangeParty={(party) => {
          setPartyNotice(null);
          commitPartyChange(save, party);
        }}
        onToggleAccountHero={handleToggleAccountHero}
        onUseMyCharacters={handleUseMyCharacters}
        onOpenWizard={() => {
          setPartyNotice(null);
          setWizardOpen(true);
        }}
        onGenerateHero={handleGenerateHero}
        onImportLegacyHero={handleImportLegacyHero}
      />

      {/* Mapa Declarativo dos 12 Capítulos */}
      <ChapterRoadmap
        chapters={CAMPAIGN_VALDORIA.chapters}
        save={save}
        onPlayChapter={handleStartOrContinueChapter}
        onResumeCombat={() => commitCampaignSave(resumeCampaignProgress(prepareNewCampaign(save)))}
        onViewCompletion={() => commitCampaignSave(finishChapterScreen(save))}
      />
    </main>
  );
}
