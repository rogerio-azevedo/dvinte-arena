import { playMonsterTurns } from "@/lib/ai/tactics";
import { parseCampaignSettings } from "@/lib/campaign/adaptive";
import {
  normalizeStoryImportedAnyspell,
  type NormalizeImportedAnyspellOptions,
} from "@/lib/campaign/anyspell-import";
import {
  createCampaignCampState,
  evadeCampEncounter,
  ignoreCampCueToAmbush,
  moveHeroInCamp,
  parseCampaignCampState,
  parseCampPlacements,
  projectCampCueForViewer,
  projectCampVisionForViewer,
  reconcileCampParty,
  resolveCampPerception,
  setHeroStanceInCamp,
  startCampNightWatch,
  toggleHeroLightInCamp,
} from "@/lib/campaign/camp";
import {
  isPlayerControlledStoryCombatant,
  parseCompanionSources,
  parseStoryCompanions,
  sanitizeStoryCompanionProjection,
} from "@/lib/campaign/companions";
import {applyFreshStoryCombatHook,freshStoryCombatKind,sanitizeStoryCompanionWardTree,type StoryFreshCombatHook,type StoryWardReceiptVerifier} from "@/lib/campaign/companion-poison-ward";
import {
  applyStoryLegacyDeathValidation,
  executeDruidReplacementRitual,
  executeSanctuaryDiamondPurchase,
  executeStoryClericCompanionResurrection,
  executeStoryTempleCompanionService,
  getEffectiveStoryCompanionReturnState,
  grantCoopCompanionResurrectionConsent,
  markCoopClockAdvanceReady,
  parseStoryCompanionReturnState,
  projectStoryCompanionReturnStateForParty,
} from "@/lib/campaign/companion-return";
import type { AnimalCompanionTrickId } from "@/lib/rules/companions";
import type { CorpseBodyState, DeathCause, P5ResurrectionSpellId } from "@/lib/rules/spells/p5-resurrection";
import {
  acceptDynamicCampDefeat,
  closeDynamicCamp,
  confirmDynamicCampNight,
  expireDynamicCampPendingRolls,
  openDynamicCamp,
  parseDynamicCampState,
  resolveDynamicCampChoice,
  resolveDynamicCampPendingRoll,
  resolveDynamicCampWatchCheck,
  resumeDynamicCampRest,
  retryDynamicCampCombat,
  sanitizeDynamicCampForCoopViewer,
  setDynamicCampPlayerReady,
  updateDynamicCampCombat,
  updateDynamicCampPlan,
  type DynamicCampPlanConfig,
} from "@/lib/campaign/dynamic-camp";
import { isSavedAdaptivePlan } from "@/lib/campaign/encounter";
import {
  JOURNEY_RESOURCES_VERSION,
  parseCanonicalPartyVitals,
  parseJourneyClock,
  parseJourneyResources,
  restoreStoryCombatDivineMetamagic,
} from "@/lib/campaign/journey-resources";
import {
  advanceJourneyEncounter,
  advanceJourneyScene,
  changeJourneyEquipment,
  changeJourneyToken,
  chooseJourneyOption,
  finishJourney,
  journeyStage,
  skipOptionalEncounter,
  type CampaignEquipmentCommand,
} from "@/lib/campaign/journey";
import {
  createCampaignPilotHero,
  isValidCampaignHero,
  PILOT_CLASS_OPTIONS,
} from "@/lib/campaign/party";
import {
  beginPrologue,
  completePrologue,
  createInitialCampaignSave,
  finishChapterScreen,
  openChapterIntro,
  restartChapterFromCheckpoint,
  startChapterCombat,
  toggleActiveCombatHeroLight,
  updateActiveCombat,
} from "@/lib/campaign/storage";
import {
  getHeroActiveLightIds,
  parseSessionVisionState,
  projectCampaignCombatForViewer,
  campaignActionTargetsVisible,
  resolveCampaignActionWithFogBump,
  type HeroLightItemId,
} from "@/lib/campaign/vision";
import {
  advanceExplorationDetectMagic,
  applyExplorationOutcome,
  canUseExplorationUtilitySpells,
  cancelExplorationDetectMagic,
  castExplorationPurifyFood,
  castExplorationDetectPoison,
  evaluateExplorationReadMagic,
  expireExplorationPendingRolls,
  expireExplorationUtilityRolls,
  getExplorationTarget,
  hasPendingExplorationTrapRolls,
  parseExplorationState,
  requestExplorationCheck,
  resolveExplorationPendingRoll,
  resolveExplorationTrapRoll,
  resolveExplorationUtilityRoll,
  sanitizeExplorationUtilityStateForViewer,
  startExplorationDetectMagic,
  startExplorationReadMagic,
} from "@/lib/campaign/exploration";
import {
  canPreparePartyOutOfCombat,
  executeOutOfCombatAction,
  type OutOfCombatActionInput,
} from "@/lib/campaign/out-of-combat";
import {
  beginPostCombatExploration,
  interactInPostCombat,
  moveHeroInPostCombat,
  projectPostCombatForViewer,
  reactToPostCombatSense,
  searchAreaInPostCombat,
  type PostCombatSense,
} from "@/lib/campaign/post-combat";
import {
  hasBlockingPostCombatSecondaryEncounter,
  isActivePostCombatSecondaryEncounter,
  validatePostCombatSecondaryForCoopRestore,
} from "@/lib/campaign/post-combat-mimic";
import type { CampaignSaveV1, CampaignSettings } from "@/lib/campaign/types";
import type { EphemeralCueBroadcast, HeroSceneStance } from "@/lib/tabletop/scene";
import type { ViewerVisionProjection } from "@/lib/rules/vision";
import { canAccessChapter, getCampaignChapter } from "@/lib/campaign/valdoria";
import { initialHeroVitals } from "@/lib/game/gm-campaign/engine";
import { MAX_PARTY_SIZE } from "@/lib/game/progression";
import { applyAction, currentActor, expirePendingRolls } from "@/lib/rules/combat/engine";
import {
  authorizeRollResolution,
  detectTamperedRollPayload,
  findRollRequest,
  hasBlockingPendingRolls,
  type InteractiveRollConfig,
} from "@/lib/rules/interactive-rolls";
import type { AnimalCompanionRecord } from "@/lib/rules/companions";
import { validateTerrainLayout } from "@/lib/rules/terrain";
import type { CharacterBuild, CombatAction, HeroVitals, Position } from "@/lib/rules/types";

export class CampaignError extends Error {
  constructor(
    readonly code: "denied" | "conflict" | "invalid" | "incompatible",
  ) {
    super(code);
  }
}
export function requireRule(
  test: unknown,
  code: CampaignError["code"] = "invalid",
): asserts test {
  if (!test) throw new CampaignError(code);
}

export type HeroOwner = {
  userId: string;
  classId: string | null;
  hero: CharacterBuild | null;
};
type Progress = Omit<CampaignSaveV1, "mode" | "revision" | "party">;
export type CampaignSnapshot = {
  format: 1;
  roster: string[];
  progress: Progress;
};

export function snapshot(save: CampaignSaveV1): CampaignSnapshot {
  const { mode, revision, party, ...progress } = save;
  requireRule(
    mode === "local-pilot" && revision > 0 && party.every((h) => h.ownerId),
  );
  return { format: 1, roster: party.map((h) => h.ownerId!), progress };
}

// The local parser may reset a damaged save. Never use its recovery path for online state.
export function restore(
  raw: unknown,
  revision: number,
  members: HeroOwner[],
  verifyStoryWard: StoryWardReceiptVerifier = () => false,
): CampaignSaveV1 {
  const record = raw as {
    format?: number;
    activeUserIds?: string[];
    roster?: string[];
    progress?: Progress;
  } | null;
  const format = record?.format;
  requireRule(record && (format === 1 || format === 0), "incompatible");
  // Format 0 models the migration fixture only. A local save has no online envelope.
  const ids = format === 0 ? record.activeUserIds : record.roster;
  const p = record.progress;
  requireRule(
    p?.schemaVersion === 1 &&
      p.campaignId === "valdoria" &&
      parseCampaignSettings(p.settings) &&
      Array.isArray(p.completedChapterIds) &&
      p.claimedRewards &&
      p.completedChapterIds.every(
        (id) =>
          getCampaignChapter(id) && p.claimedRewards[id]?.chapterId === id,
      ) &&
      (p.phase !== "chapter_complete" ||
        p.completedChapterIds.includes(p.activeChapterId)) &&
      p.chapterAttempts &&
      canAccessChapter(
        getCampaignChapter(p.activeChapterId),
        p.completedChapterIds,
      ) &&
      [
        "overview",
        "prologue",
        "chapter_intro",
        "chapter_scene",
        "chapter_complete",
        "combat",
      ].includes(p.phase) &&
      Array.isArray(ids) &&
      ids.length >= 1 &&
      ids.length <= MAX_PARTY_SIZE &&
      new Set(ids).size === ids.length,
    "incompatible",
  );
  const party = ids.map((id) => {
    const hero = members.find((m) => m.userId === id)?.hero;
    requireRule(
      hero &&
        hero.ownerId === id &&
        hero.id &&
        hero.level >= 1 &&
        hero.level <= 20 &&
        Number.isFinite(hero.xp),
      "incompatible",
    );
    return hero;
  });
  const save: CampaignSaveV1 = { ...p, mode: "local-pilot", party, revision };
  const allMemberHeroes = members
    .map((m) => m.hero)
    .filter((h): h is CharacterBuild => Boolean(h));
  const allMemberHeroIds = new Set(allMemberHeroes.map((h) => h.id));
  if (p.journeyResourcesVersion !== undefined) {
    requireRule(p.journeyResourcesVersion === JOURNEY_RESOURCES_VERSION, "incompatible");
  }
  if (p.journeyClock !== undefined) {
    requireRule(parseJourneyClock(p.journeyClock, true) !== null, "incompatible");
  }
  if (p.journeyResources !== undefined) {
    requireRule(parseJourneyResources(p.journeyResources, true) !== null, "incompatible");
  }
  if (p.partyVitals !== undefined) {
    const validatedVitals = parseCanonicalPartyVitals(p.partyVitals, allMemberHeroes, {
      strict: true,
    });
    requireRule(validatedVitals !== null, "incompatible");
  }
  if (p.dynamicCamp !== undefined && p.dynamicCamp !== null) {
    requireRule(parseDynamicCampState(p.dynamicCamp, true) !== null, "incompatible");
  }
  if (p.companions !== undefined) {
    const validatedCompanions = parseStoryCompanions(p.companions, allMemberHeroes, {
      strict: true,
      requireOwnerUserMatch: true,
    });
    requireRule(validatedCompanions !== null, "incompatible");
  }
  if (p.companionReturnState !== undefined) {
    const validatedReturnState = parseStoryCompanionReturnState(
      p.companionReturnState,
      new Set((p.companions ?? []).map((c) => c.id)),
      true,
    );
    requireRule(validatedReturnState !== null, "incompatible");
  }
  if (p.companionSources !== undefined) {
    const validatedSources = parseCompanionSources(
      p.companionSources,
      allMemberHeroIds,
      true,
    );
    requireRule(validatedSources !== null, "incompatible");
  }
  if (p.exploration !== undefined) {
    requireRule(parseExplorationState(p.exploration) !== undefined, "incompatible");
  }
  const chapter = getCampaignChapter(p.activeChapterId);
  const stage = journeyStage(save);
  if (chapter?.journey) requireRule(stage, "incompatible");
  requireRule(
    new Set(party.map((h) => h.id)).size === party.length,
    "incompatible",
  );
  if (p.phase === "combat") {
    const cp = p.checkpoint,
      combat = p.activeCombat;
    const hasSecondaryEncounter = Boolean(p.postCombat?.secondaryEncounter);
    if (hasSecondaryEncounter) {
      requireRule(
        validatePostCombatSecondaryForCoopRestore(save, allMemberHeroes),
        "incompatible",
      );
    }
    requireRule(
      cp &&
        combat &&
        cp.chapterId === p.activeChapterId &&
        isSavedAdaptivePlan(cp.plan) &&
        cp.plan.encounterId ===
          (stage?.kind === "encounter" || stage?.kind === "camp"
            ? stage.encounter.id
            : chapter?.encounter?.id) &&
        (!stage ||
          (cp.stageId === stage.id &&
            cp.encounterId === cp.plan.encounterId)) &&
        (hasSecondaryEncounter
          ? p.postCombat!.secondaryEncounter!.seed === combat.seed
          : cp.plan.seed === combat.seed) &&
        combat.map &&
        validateTerrainLayout(combat.map).length === 0 &&
        ["active", "party_won", "party_lost"].includes(combat.status) &&
        Array.isArray(combat.combatants) &&
        combat.combatants.filter((c) => c.team === "party" && !c.companionMeta)
          .length === party.length &&
        Array.isArray(cp.partySnapshot) &&
        cp.plan.adaptive?.difficulty === p.settings?.difficulty &&
        cp.partySnapshot.length === party.length &&
        party.every(
          (h, i) =>
            cp.partySnapshot[i]?.id === h.id &&
            cp.partySnapshot[i].ownerId === h.ownerId &&
            combat.combatants.some(
              (c) =>
                c.team === "party" &&
                !c.companionMeta &&
                c.id === h.id &&
                c.ownerId === h.ownerId,
            ),
        ),
      "incompatible",
    );
    if (cp.companionsSnapshot !== undefined) {
      const validatedCpCompanions = parseStoryCompanions(
        cp.companionsSnapshot,
        allMemberHeroes,
        { strict: true, requireOwnerUserMatch: true },
      );
      requireRule(validatedCpCompanions !== null, "incompatible");
    }
    if (cp.companionReturnStateSnapshot !== undefined) {
      const validatedCpReturnState = parseStoryCompanionReturnState(
        cp.companionReturnStateSnapshot,
        new Set((cp.companionsSnapshot ?? []).map((c) => c.id)),
        true,
      );
      requireRule(validatedCpReturnState !== null, "incompatible");
    }
    if (cp.partyVitalsSnapshot !== undefined) {
      const validatedCpVitals = parseCanonicalPartyVitals(
        cp.partyVitalsSnapshot,
        allMemberHeroes,
        { strict: true },
      );
      requireRule(validatedCpVitals !== null, "incompatible");
    }
    if (cp.journeyClockSnapshot !== undefined) {
      requireRule(parseJourneyClock(cp.journeyClockSnapshot, true) !== null, "incompatible");
    }
    if (cp.journeyResourcesSnapshot !== undefined) {
      requireRule(
        parseJourneyResources(cp.journeyResourcesSnapshot, true) !== null,
        "incompatible",
      );
    }
    // Valida integridade e ACL de todos os companheiros presentes no combate (sem duplicação nem fraude de dono).
    const companionCombatants = combat.combatants.filter(
      (c) => c.team === "party" && Boolean(c.companionMeta),
    );
    const seenCompCombatantIds = new Set<string>();
    const seenCompIds = new Set<string>();
    const seenOwnerKind = new Set<string>();
    const savedCompanionById = new Map(
      (p.companions ?? []).map((comp) => [comp.id, comp]),
    );
    for (const compUnit of companionCombatants) {
      const meta = compUnit.companionMeta!;
      const ownerHero = party.find((h) => h.id === meta.ownerCombatantId);
      const savedComp = savedCompanionById.get(meta.companionId);
      const pairKey = `${meta.ownerCombatantId}:${meta.kind}`;
      requireRule(
        ownerHero &&
          compUnit.ownerId === ownerHero.ownerId &&
          savedComp &&
          savedComp.ownerEntityId === ownerHero.id &&
          savedComp.ownerUserId === ownerHero.ownerId &&
          !seenCompCombatantIds.has(compUnit.id) &&
          !seenCompIds.has(meta.companionId) &&
          !seenOwnerKind.has(pairKey),
        "incompatible",
      );
      seenCompCombatantIds.add(compUnit.id);
      seenCompIds.add(meta.companionId);
      seenOwnerKind.add(pairKey);
    }
    if (stage?.kind === "camp" && cp.campSnapshot) {
      requireRule(
        parseCampPlacements(cp.campSnapshot.placements, party, stage.encounter.map) &&
          typeof cp.campSnapshot.partyAlerted === "boolean",
        "incompatible",
      );
    }
    if (p.activeCombatVision !== undefined && p.activeCombatVision !== null) {
      requireRule(
        parseSessionVisionState(p.activeCombatVision, combat.map),
        "incompatible",
      );
    } else if (
      (stage?.kind === "encounter" || stage?.kind === "camp") &&
      stage.encounter.vision?.enabled
    ) {
      throw new CampaignError("incompatible");
    }
    requireRule(!p.activeCamp, "incompatible");
  } else {
    requireRule(!p.activeCombat && !p.checkpoint && !p.activeCombatVision, "incompatible");
    if (p.phase === "chapter_scene" && stage?.kind === "camp") {
      requireRule(
        p.activeCamp && parseCampaignCampState(p.activeCamp, stage, party),
        "incompatible",
      );
    } else {
      requireRule(!p.activeCamp, "incompatible");
    }
  }
  const restoredCombat = restoreStoryCombatDivineMetamagic(
    save.activeCombat, save.checkpoint?.partySnapshot ?? [], save.journeyResourcesVersion,
  );
  return sanitizeStoryCompanionWardTree(restoredCombat !== save.activeCombat ? {...save, activeCombat:restoredCombat ?? null}:save,allMemberHeroes,verifyStoryWard);
}

export function validClass(classId: string | null): asserts classId is string {
  requireRule(PILOT_CLASS_OPTIONS.some((c) => c.id === classId));
}

export function newHero(
  person: HeroOwner,
  level: number,
  id: string,
  seed: number,
) {
  validClass(person.classId);
  return {
    ...createCampaignPilotHero(person.classId, seed, level),
    ownerId: person.userId,
    id,
  };
}

export function cloneHeroForCoop(
  source: CharacterBuild,
  ownerId: string,
  id: string,
  options?: NormalizeImportedAnyspellOptions,
): CharacterBuild {
  requireRule(isValidCampaignHero(source));
  // Imported official characters are validated above; pilot-only class options apply only to generated heroes.
  const cloned = structuredClone(source);
  const copy: CharacterBuild = {
    ...cloned,
    id,
    ownerId,
    bag: cloned.bag ? [...cloned.bag] : [],
  };
  return normalizeStoryImportedAnyspell(copy, {
    targetRestEpoch: options?.targetRestEpoch ?? 1,
    nowIso: options?.nowIso,
  });
}

export function initialSave(
  hero: CharacterBuild,
  settings: CampaignSettings,
  now: string,
  options?: {
    allowAnyLevel?: boolean;
    companions?: AnimalCompanionRecord[];
    companionSources?: Record<string, string>;
  },
) {
  const parsed = parseCampaignSettings(settings);
  requireRule(
    parsed &&
      (options?.allowAnyLevel
        ? hero.level >= 1 && hero.level <= 20
        : hero.level === parsed.startingLevel),
  );
  return {
    ...createInitialCampaignSave([hero], now),
    settings: parsed,
    ...(options?.companions && options.companions.length > 0
      ? { companions: options.companions }
      : {}),
    ...(options?.companionSources && Object.keys(options.companionSources).length > 0
      ? { companionSources: options.companionSources }
      : {}),
  };
}

export function selectRoster(
  save: CampaignSaveV1,
  selected: HeroOwner[],
  generate: (person: HeroOwner, level: number) => CharacterBuild,
) {
  requireRule(
    !save.dynamicCamp && save.phase !== "combat" && !save.activeCombat && !save.checkpoint &&
      !(Boolean(save.exploration?.pendingRolls?.some((r) => r.status === "pending") ||
      save.exploration?.pendingTrapRolls?.some((r) => r.status === "pending"))),
    "conflict",
  );
  requireRule(
    selected.length > 0 &&
      selected.length <= MAX_PARTY_SIZE &&
      new Set(selected.map((s) => s.userId)).size === selected.length,
  );
  const staying = save.party.filter((h) =>
    selected.some((s) => s.userId === h.ownerId),
  );
  const level = staying.length
    ? Math.min(...staying.map((h) => h.level))
    : save.settings!.startingLevel;
  const existingPartyIds = new Set(save.party.map((h) => h.id));
  const currentRestEpoch = save.journeyClock?.restEpoch ?? 1;
  let nextPartyVitals: Record<string, HeroVitals> | undefined = save.partyVitals
    ? structuredClone(save.partyVitals)
    : undefined;

  const nextParty = selected.map((person) => {
    const candidate = person.hero ?? generate(person, level);
    const alreadyKnown =
      existingPartyIds.has(candidate.id) || Boolean(save.partyVitals?.[candidate.id]);
    if (alreadyKnown) {
      // Herói continuando ou retornando: NUNCA renormaliza nem reseta estado anterior!
      return candidate;
    }
    // Late join legítimo entre encontros: aplica a mesma validação/normalização de Anyspell
    // alinhada à época atual da campanha (`currentRestEpoch`) e identidade local.
    const normalized = normalizeStoryImportedAnyspell(candidate, {
      targetRestEpoch: currentRestEpoch,
      nowIso: save.updatedAt,
    });
    const importedAnyspell = normalized.grimoire?.anyspellPreparations;
    if (nextPartyVitals || (importedAnyspell && currentRestEpoch > 1)) {
      if (!nextPartyVitals) nextPartyVitals = {};
      const baseVitals = initialHeroVitals(normalized, save.updatedAt);
      nextPartyVitals[normalized.id] = {
        ...baseVitals,
        spellRestEpoch: currentRestEpoch,
        ...(importedAnyspell
          ? { anyspellPreparations: structuredClone(importedAnyspell) }
          : {}),
      };
    }
    return normalized;
  });
  const stage = journeyStage(save);
  const nextCamp =
    save.phase === "chapter_scene" && stage?.kind === "camp"
      ? save.activeCamp
        ? reconcileCampParty(stage, save.activeCamp, nextParty)
        : createCampaignCampState(stage, nextParty)
      : save.activeCamp;
  return {
    ...save,
    party: nextParty,
    ...(nextPartyVitals !== undefined ? { partyVitals: nextPartyVitals } : {}),
    ...(nextCamp !== undefined ? { activeCamp: nextCamp } : {}),
  };
}

export type GameCommand =
  | {
      type:
        | "advance"
        | "start"
        | "retry"
        | "skip"
        | "explore-start"
        | "explore-search"
        | "camp-watch"
        | "camp-ignore-cue"
        | "camp-evade";
    }
  | { type: "chapter"; chapterId: string }
  | { type: "choice"; optionId: string }
  | { type: "equipment"; equipment: CampaignEquipmentCommand }
  | { type: "token"; tokenId: string }
  | { type: "light"; itemId: HeroLightItemId; active: boolean }
  | { type: "camp-move"; destination: Position }
  | { type: "camp-stance"; stance: HeroSceneStance }
  | { type: "camp-light"; itemId: HeroLightItemId; active: boolean }
  | {
      type: "camp-perceive";
      skillId: "listen" | "spot";
      stimulusChoiceId?: string;
      accessibleBypass?: boolean;
    }
  | { type: "explore-move"; destination: Position }
  | { type: "explore-sense"; sense: PostCombatSense; choiceId?: string }
  | { type: "explore-interact"; targetId: string }
  | { type: "explore-check"; targetId: string; actionId: string }
  | { type: "explore-resolve-roll"; rollRequestId: string; expectedRollVersion?: number }
  | { type: "explore-apply-outcome"; targetId: string }
  | {
      type: "utility-detect-magic-start";
      preparedEntryId?: string;
      coneFacingDeg: number;
    }
  | {
      type: "utility-detect-magic-advance";
      expectedStateVersion: number;
      coneFacingDeg: number;
    }
  | { type: "utility-detect-magic-cancel"; expectedStateVersion: number }
  | { type: "utility-read-magic-start"; preparedEntryId?: string }
  | {
      type: "utility-read-magic-evaluate";
      inscriptionId?: string;
      explicitInteractionConfirmed?: boolean;
    }
  | {
      type: "utility-purify-food";
      preparedEntryId?: string;
      targetId?: string;
      allowPartialVolume?: boolean;
    }
  | { type: "utility-detect-poison"; preparedEntryId: string; targetId: string }
  | { type: "utility-resolve-roll"; rollRequestId: string; expectedRollVersion?: number }
  | { type: "prepare-action"; action: OutOfCombatActionInput }
  | {
      type: "companion-return-validate-legacy";
      companionId: string;
      deathAtElapsedSeconds: number;
      deathCause: Exclude<DeathCause, "unknown">;
      bodyState: CorpseBodyState;
      explicitUserConfirmed: true;
      notePt?: string;
    }
  | {
      type: "companion-return-coop-consent";
      companionId: string;
      spellId: P5ResurrectionSpellId;
    }
  | {
      type: "companion-return-coop-ready";
      companionId: string;
      actionKind: "druid-ritual-24h" | "temple-travel";
    }
  | {
      type: "companion-return-cleric-resurrect";
      companionId: string;
      casterHeroId: string;
      spellId: P5ResurrectionSpellId;
      selectedSource?:
        | { kind: "prepared"; preparedEntryId: string }
        | { kind: "scroll"; instanceId: string; ownerHeroId: string };
    }
  | {
      type: "companion-return-temple-service";
      companionId: string;
      serviceKind: "raise-dead" | "gentle-repose";
      paymentMode: "gold-only" | "own-diamonds-plus-fee";
    }
  | {
      type: "companion-return-buy-diamond";
      buyerHeroId: string;
      diamondItemId: "diamond-500gp" | "diamond-1000gp" | "diamond-5000gp" | "diamond-10000gp";
      quantity: number;
    }
  | {
      type: "companion-return-druid-ritual";
      companionId: string;
      ownerHeroId: string;
      newSpeciesId: string;
      newName: string;
      knownTricks: AnimalCompanionTrickId[];
      bonusTricks: AnimalCompanionTrickId[];
      confirmedSeparateNewAnimal: true;
      confirmedDuplicateNameIsNewAnimal?: boolean;
    }
  | {
      type:
        | "dcamp-open"
        | "dcamp-confirm"
        | "dcamp-retry"
        | "dcamp-accept-defeat"
        | "dcamp-resume-rest"
        | "dcamp-close";
    }
  | { type: "dcamp-plan"; patch: Partial<DynamicCampPlanConfig> }
  | { type: "dcamp-ready"; ready: boolean }
  | { type: "dcamp-watch-check"; skillId: "listen" | "spot" }
  | { type: "dcamp-choice"; choiceId: string }
  | {
      type: "dcamp-resolve-roll";
      rollRequestId: string;
      expectedRollVersion?: number;
    }
  | { type: "dcamp-act"; action: CombatAction }
  | { type: "act"; action: CombatAction };

const DYNAMIC_CAMP_ALLOWED_COMMANDS = new Set<GameCommand["type"]>([
  "dcamp-plan",
  "dcamp-ready",
  "dcamp-confirm",
  "dcamp-watch-check",
  "dcamp-choice",
  "dcamp-resolve-roll",
  "dcamp-act",
  "dcamp-retry",
  "dcamp-accept-defeat",
  "dcamp-resume-rest",
  "dcamp-close",
  "prepare-action",
]);

function advance(save: CampaignSaveV1, now: string) {
  switch (save.phase) {
    case "overview":
      return beginPrologue(save, now);
    case "prologue":
      return completePrologue(save, now);
    case "chapter_scene":
      return journeyStage(save)?.kind === "ending"
        ? finishJourney(save, now)
        : advanceJourneyScene(save, now);
    case "combat":
      requireRule(
        save.activeCombat?.status === "party_won" &&
          !hasBlockingPostCombatSecondaryEncounter(save),
      );
      if (journeyStage(save)) return advanceJourneyEncounter(save, now);
      return {
        ...finishChapterScreen(save, now),
        checkpoint: null,
        activeCombat: null,
        activeCombatVision: null,
        postCombat: null,
      };
    default:
      throw new CampaignError("invalid");
  }
}

// Only commands enter this adapter. Combat, budget, seed and rewards are computed here.
export function transition(
  save: CampaignSaveV1,
  actor: string,
  host: boolean,
  cmd: GameCommand,
  now: string,
  options?: {
    interactiveRolls?: InteractiveRollConfig;
    onlineOtherUserIds?: readonly string[];
    requestKey?: string;
    /** Internal P1B QA opt-in, no public/store caller. Do not promote until full host gate. */
    storyPounceGrappleQa?: true;
    /** Internal hook only, no client DTO or production caller in C1b. */
    prepareFreshStoryCombat?: StoryFreshCombatHook;
    executeStoryPreparation?: (save:CampaignSaveV1,action:OutOfCombatActionInput,now:string)=>CampaignSaveV1;
  },
): CampaignSaveV1 {
  // Guarda central da máquina de estados do acampamento dinâmico:
  // nenhum comando de história/combate/equip/token/avanço/escolha pode vazar ou rodar em paralelo ao acampamento.
  if (save.dynamicCamp) {
    requireRule(DYNAMIC_CAMP_ALLOWED_COMMANDS.has(cmd.type), "conflict");
  }
  let next: CampaignSaveV1;
  let freshPrepared=false;
  const prepareFresh=(candidate:CampaignSaveV1)=>{
    const freshKind=freshStoryCombatKind(save,candidate);
    if(freshPrepared||!freshKind)return candidate;
    freshPrepared=true;
    const prepared=applyFreshStoryCombatHook(save,candidate,options?.prepareFreshStoryCombat);
    // P1A definitive server Story main encounter only. Existing saves, night
    // encounters and other hosts are untouched; no client-supplied marker.
    const combat=prepared.activeCombat;
    if(freshKind==="main"&&combat?.status==="active"&&combat.interactiveRolls?.enabled&&combat.interactiveRolls.phase==="initiative"&&combat.actionLog.length===0){
      return {...prepared,activeCombat:{...combat,fleshrakerStoryTrip:true as const,...(options?.storyPounceGrappleQa===true?{fleshrakerPounceGrapplePractice:true as const}:{})}};
    }
    return prepared;
  };
  if (cmd.type === "act") {
    const combat = save.activeCombat;
    requireRule(save.phase === "combat" && combat?.status === "active");
    const isRollAction =
      cmd.action.type === "resolve-roll" || cmd.action.type === "resolve-rolls-batch";
    if (isRollAction) {
      requireRule(!detectTamperedRollPayload(cmd.action));
      const ir = combat.interactiveRolls;
      requireRule(ir?.enabled);
      const reqIds =
        cmd.action.type === "resolve-rolls-batch"
          ? Array.from(new Set(cmd.action.rollRequestIds ?? []))
          : cmd.action.rollRequestId
            ? [cmd.action.rollRequestId]
            : [];
      requireRule(reqIds.length > 0);
      const nowMs = Date.parse(now) || Date.now();
      for (const reqId of reqIds) {
        const lookup = findRollRequest(ir, reqId);
        requireRule(lookup);
        requireRule(
          isPlayerControlledStoryCombatant(combat, save.party, lookup.request.actorId, actor),
          "denied",
        );
        const actorUnit = combat.combatants.find((c) => c.id === lookup.request.actorId);
        const auth = authorizeRollResolution({
          request: lookup.request,
          actorCombatant: actorUnit,
          requesterRole: "player",
          requesterUserId: actor,
        });
        requireRule(auth.ok, auth.ok ? "denied" : auth.status === 409 ? "conflict" : "denied");
        if (lookup.isPending) {
          if (
            cmd.action.expectedRollVersion !== undefined &&
            lookup.request.version !== cmd.action.expectedRollVersion
          ) {
            throw new CampaignError("conflict");
          }
          if (nowMs < lookup.request.availableAtMs) {
            throw new CampaignError("conflict");
          }
        }
      }
      const afterRoll = applyAction(combat, cmd.action, {
        aooMode: "prompt",
        rollResolutionSource: "manual",
        rollResolvedByUserId: actor,
        nowMs,
      });
      let updated = updateActiveCombat(save, afterRoll, now);
      if (
        updated.activeCombat?.status === "active" &&
        !updated.activeCombat.pendingAoo &&
        !updated.activeCombat.pendingHellfireShield &&
        !hasBlockingPendingRolls(updated.activeCombat) &&
        currentActor(updated.activeCombat).team === "monsters"
      ) {
        const afterMonsters = playMonsterTurns(updated.activeCombat, 40, {
          aooMode: "prompt",
          vision: updated.activeCombatVision,
        });
        if (afterMonsters !== updated.activeCombat) {
          updated = updateActiveCombat(updated, afterMonsters, now);
        }
      }
      return updated;
    }
    requireRule(!hasBlockingPendingRolls(combat), "conflict");
    const unit = combat.pendingAoo
      ? combat.combatants.find((c) => c.id === combat.pendingAoo!.reactorId)
      : currentActor(combat);
    requireRule(
      unit &&
        unit.team === "party" &&
        unit.ownerId === actor &&
        cmd.action.actorId === unit.id &&
        isPlayerControlledStoryCombatant(combat, save.party, unit.id, actor),
      "denied",
    );
    if (cmd.action.type === "command-companion") {
      const targetComp = combat.combatants.find((c) => c.id === cmd.action.targetId);
      requireRule(
        !unit.companionMeta &&
          targetComp &&
          targetComp.team === "party" &&
          targetComp.ownerId === actor &&
          targetComp.companionMeta?.ownerCombatantId === unit.id,
        "denied",
      );
    }
    requireRule(
      Boolean(combat.pendingAoo) ===
        (cmd.action.type === "aoo" || cmd.action.type === "decline-aoo"),
    );
    const viewerHeroId = unit.companionMeta?.ownerCombatantId ?? unit.id;
    requireRule(
      campaignActionTargetsVisible(combat, cmd.action, save.activeCombatVision, [viewerHeroId]),
      "denied",
    );
    if (save.activeCombatVision?.enabled) {
      const { combat: afterPlayer } = resolveCampaignActionWithFogBump({
        combat,
        action: cmd.action,
        vision: save.activeCombatVision,
        viewerHeroIds: [viewerHeroId],
        applyOpts: { aooMode: "prompt" },
      });
      let updated = updateActiveCombat(save, afterPlayer, now);
      if (
        updated.activeCombat?.status === "active" &&
        !updated.activeCombat.pendingAoo &&
        !hasBlockingPendingRolls(updated.activeCombat) &&
        currentActor(updated.activeCombat).team === "monsters"
      ) {
        const afterMonsters = playMonsterTurns(updated.activeCombat, 40, {
          aooMode: "prompt",
          vision: updated.activeCombatVision,
        });
        if (afterMonsters !== updated.activeCombat) {
          updated = updateActiveCombat(updated, afterMonsters, now);
        }
      }
      next = updated;
    } else {
      const { combat: afterPlayer } = resolveCampaignActionWithFogBump({
        combat,
        action: cmd.action,
        vision: null,
        viewerHeroIds: [viewerHeroId],
        applyOpts: { aooMode: "prompt" },
      });
      let updated = updateActiveCombat(save, afterPlayer, now);
      if (
        updated.activeCombat?.status === "active" &&
        !updated.activeCombat.pendingAoo &&
        currentActor(updated.activeCombat).team === "monsters"
      ) {
        const afterMonsters = playMonsterTurns(updated.activeCombat, 40, {
          aooMode: "prompt",
          vision: null,
        });
        if (afterMonsters !== updated.activeCombat) {
          updated = updateActiveCombat(updated, afterMonsters, now);
        }
      }
      next = updated;
    }
  } else if (cmd.type === "light") {
    const hero = save.party.find((h) => h.ownerId === actor);
    requireRule(hero, "denied");
    const canLight =
      save.phase === "combat" &&
      save.activeCombatVision?.enabled &&
      (save.activeCombat?.status === "active" ||
        (save.activeCombat?.status === "party_won" && Boolean(save.postCombat?.active)));
    requireRule(canLight, "conflict");
    next = toggleActiveCombatHeroLight(save, hero.id, cmd.itemId, cmd.active, now);
  } else if (cmd.type === "explore-move") {
    const hero = save.party.find((h) => h.ownerId === actor);
    requireRule(hero, "denied");
    requireRule(
      save.phase === "combat" &&
        save.activeCombat?.status === "party_won" &&
        Boolean(save.postCombat?.active),
      "conflict",
    );
    next = moveHeroInPostCombat(save, hero.id, cmd.destination, Date.parse(now) || Date.now(), now);
  } else if (cmd.type === "explore-sense") {
    const hero = save.party.find((h) => h.ownerId === actor);
    requireRule(hero, "denied");
    requireRule(
      save.phase === "combat" &&
        save.activeCombat?.status === "party_won" &&
        Boolean(save.postCombat?.active),
      "conflict",
    );
    next = reactToPostCombatSense(
      save,
      hero.id,
      cmd.sense,
      cmd.choiceId,
      Date.parse(now) || Date.now(),
      now,
    );
  } else if (cmd.type === "explore-search") {
    const hero = save.party.find((h) => h.ownerId === actor);
    requireRule(hero, "denied");
    requireRule(
      save.phase === "combat" &&
        save.activeCombat?.status === "party_won" &&
        Boolean(save.postCombat?.active),
      "conflict",
    );
    next = searchAreaInPostCombat(save, hero.id, now);
  } else if (cmd.type === "explore-interact") {
    const hero = save.party.find((h) => h.ownerId === actor);
    requireRule(hero, "denied");
    requireRule(
      save.phase === "combat" &&
        save.activeCombat?.status === "party_won" &&
        Boolean(save.postCombat?.active) &&
        !hasBlockingPostCombatSecondaryEncounter(save),
      "conflict",
    );
    next = interactInPostCombat(save, hero.id, cmd.targetId, now, {
      interactiveRolls: options?.interactiveRolls,
    });
    next=prepareFresh(next);
    if (
      next.activeCombat?.status === "active" &&
      !next.activeCombat.pendingAoo &&
      !next.activeCombat.pendingHellfireShield &&
      !hasBlockingPendingRolls(next.activeCombat) &&
      currentActor(next.activeCombat).team === "monsters"
    ) {
      const afterMonsters = playMonsterTurns(next.activeCombat, 40, {
        aooMode: "prompt",
        vision: next.activeCombatVision,
      });
      if (afterMonsters !== next.activeCombat) {
        next = updateActiveCombat(next, afterMonsters, now);
      }
    }
  } else if (cmd.type === "explore-check") {
    const hero = save.party.find((h) => h.ownerId === actor);
    requireRule(hero, "denied");
    requireRule(save.phase !== "combat", "conflict");
    const targetSpec = getExplorationTarget(cmd.targetId);
    requireRule(targetSpec, "invalid");
    const actorKey = targetSpec.attemptPolicy === "once-per-party" ? "party" : hero.id;
    const existingPendingForSlot = (save.exploration?.pendingRolls ?? []).find(
      (r) =>
        r.status === "pending" &&
        r.continuation.kind === "exploration-skill-check" &&
        r.continuation.targetId === targetSpec.id &&
        r.continuation.actorKey === actorKey,
    );
    if (existingPendingForSlot && existingPendingForSlot.continuation.kind === "exploration-skill-check") {
      // Mesmo (target, actorKey, actionId, herói): idempotente sem renovar prazo; outra opção/herói concorrente -> conflito 409!
      if (
        existingPendingForSlot.continuation.actionId === cmd.actionId &&
        existingPendingForSlot.continuation.characterId === hero.id
      ) {
        return save;
      }
      throw new CampaignError("conflict");
    }
    next = requestExplorationCheck(
      save,
      {
        targetId: cmd.targetId,
        actionId: cmd.actionId,
        characterId: hero.id,
        interactiveTraps: true,
        nowMs: Date.parse(now) || Date.now(),
      },
      now,
    );
  } else if (cmd.type === "explore-resolve-roll") {
    const hero = save.party.find((h) => h.ownerId === actor);
    requireRule(hero, "denied");
    const nowMs = Date.parse(now) || Date.now();
    const skillReq = (save.exploration?.pendingRolls ?? []).find(
      (r) => r.id === cmd.rollRequestId,
    );
    const trapReq = (save.exploration?.pendingTrapRolls ?? []).find(
      (r) => r.id === cmd.rollRequestId,
    );
    const pendingReq = skillReq ?? trapReq;
    if (!pendingReq) {
      // Idempotência: já resolvido ou expirado anteriormente
      const alreadyResolved =
        (save.exploration?.resolvedRolls ?? []).some((r) => r.id === cmd.rollRequestId) ||
        (save.exploration?.resolvedTrapRolls ?? []).some((r) => r.id === cmd.rollRequestId);
      requireRule(alreadyResolved);
      return save;
    }
    const targetHero = save.party.find((h) => h.id === pendingReq.actorId);
    requireRule(targetHero && targetHero.ownerId === actor, "denied");
    const auth = authorizeRollResolution({
      request: pendingReq,
      requesterRole: "player",
      requesterUserId: actor,
    });
    requireRule(auth.ok, auth.ok ? "denied" : auth.status === 409 ? "conflict" : "denied");
    if (
      cmd.expectedRollVersion !== undefined &&
      pendingReq.version !== cmd.expectedRollVersion
    ) {
      throw new CampaignError("conflict");
    }
    if (nowMs < pendingReq.availableAtMs) {
      throw new CampaignError("conflict");
    }
    if (skillReq) {
      next = resolveExplorationPendingRoll(
        save,
        {
          rollRequestId: skillReq.id,
          characterId: targetHero.id,
          requesterUserId: actor,
          source: "manual",
          expectedRollVersion: cmd.expectedRollVersion,
          nowMs,
        },
        now,
      );
    } else {
      next = resolveExplorationTrapRoll(
        save,
        {
          rollRequestId: trapReq!.id,
          characterId: targetHero.id,
          source: "manual",
          nowMs,
        },
        now,
      );
    }
  } else if (cmd.type === "explore-apply-outcome") {
    requireRule(host, "denied");
    requireRule(save.phase === "chapter_scene", "conflict");
    requireRule(!hasPendingExplorationTrapRolls(save), "conflict");
    next = applyExplorationOutcome(save, { targetId: cmd.targetId }, now);
  } else if (cmd.type === "utility-detect-magic-start") {
    // Rejeição genérica antes de debitar slot ou avançar relógio caso o cliente envie coordenadas.
    requireRule(!("position" in cmd && (cmd as { position?: unknown }).position !== undefined), "invalid");
    const hero = save.party.find((h) => h.ownerId === actor);
    requireRule(hero, "denied");
    const gate = canUseExplorationUtilitySpells(save, hero.id);
    requireRule(gate.allowed, gate.code === "phase-blocked" ? "conflict" : "invalid");
    try {
      next = startExplorationDetectMagic(
        save,
        {
          heroId: hero.id,
          preparedEntryId: cmd.preparedEntryId,
          coneFacingDeg: cmd.coneFacingDeg,
          nowMs: Date.parse(now) || Date.now(),
        },
        now,
      ).save;
    } catch {
      throw new CampaignError("invalid");
    }
  } else if (cmd.type === "utility-detect-magic-advance") {
    requireRule(!("position" in cmd && (cmd as { position?: unknown }).position !== undefined), "invalid");
    const hero = save.party.find((h) => h.ownerId === actor);
    requireRule(hero, "denied");
    const gate = canUseExplorationUtilitySpells(save, hero.id);
    requireRule(gate.allowed, gate.code === "phase-blocked" ? "conflict" : "invalid");
    const existing = save.exploration?.utilitySpells?.activeDetectMagicByHero[hero.id];
    requireRule(existing && existing.state.active, "conflict");
    requireRule(existing.state.stateVersion === cmd.expectedStateVersion, "conflict");
    try {
      next = advanceExplorationDetectMagic(
        save,
        {
          heroId: hero.id,
          expectedStateVersion: cmd.expectedStateVersion,
          coneFacingDeg: cmd.coneFacingDeg,
          nowMs: Date.parse(now) || Date.now(),
        },
        now,
      ).save;
    } catch {
      throw new CampaignError("invalid");
    }
  } else if (cmd.type === "utility-detect-magic-cancel") {
    const hero = save.party.find((h) => h.ownerId === actor);
    requireRule(hero, "denied");
    const existing = save.exploration?.utilitySpells?.activeDetectMagicByHero[hero.id];
    requireRule(existing, "conflict");
    if (existing.state.active) {
      requireRule(existing.state.stateVersion === cmd.expectedStateVersion, "conflict");
    }
    try {
      next = cancelExplorationDetectMagic(
        save,
        {
          heroId: hero.id,
          expectedStateVersion: cmd.expectedStateVersion,
          nowMs: Date.parse(now) || Date.now(),
        },
        now,
      ).save;
    } catch {
      throw new CampaignError("invalid");
    }
  } else if (cmd.type === "utility-read-magic-start") {
    const hero = save.party.find((h) => h.ownerId === actor);
    requireRule(hero, "denied");
    const gate = canUseExplorationUtilitySpells(save, hero.id);
    requireRule(gate.allowed, gate.code === "phase-blocked" ? "conflict" : "invalid");
    try {
      next = startExplorationReadMagic(
        save,
        {
          heroId: hero.id,
          preparedEntryId: cmd.preparedEntryId,
        },
        now,
      ).save;
    } catch {
      throw new CampaignError("invalid");
    }
  } else if (cmd.type === "utility-read-magic-evaluate") {
    const hero = save.party.find((h) => h.ownerId === actor);
    requireRule(hero, "denied");
    const gate = canUseExplorationUtilitySpells(save, hero.id);
    requireRule(gate.allowed, gate.code === "phase-blocked" ? "conflict" : "invalid");
    try {
      next = evaluateExplorationReadMagic(
        save,
        {
          heroId: hero.id,
          inscriptionId: cmd.inscriptionId,
          explicitInteractionConfirmed: cmd.explicitInteractionConfirmed,
          nowMs: Date.parse(now) || Date.now(),
        },
        now,
      ).save;
    } catch {
      throw new CampaignError("invalid");
    }
  } else if (cmd.type === "utility-purify-food") {
    const hero = save.party.find((h) => h.ownerId === actor);
    requireRule(hero, "denied");
    const gate = canUseExplorationUtilitySpells(save, hero.id);
    requireRule(gate.allowed, gate.code === "phase-blocked" ? "conflict" : "invalid");
    try {
      next = castExplorationPurifyFood(
        save,
        {
          heroId: hero.id,
          preparedEntryId: cmd.preparedEntryId,
          targetId: cmd.targetId,
          allowPartialVolume: cmd.allowPartialVolume,
          nowMs: Date.parse(now) || Date.now(),
        },
        now,
      ).save;
    } catch {
      throw new CampaignError("invalid");
    }
  } else if (cmd.type === "utility-detect-poison") {
    const hero=save.party.find(h=>h.ownerId===actor);
    requireRule(hero,"denied");
    const gate=canUseExplorationUtilitySpells(save,hero.id);
    requireRule(gate.allowed,gate.code==="phase-blocked"?"conflict":"invalid");
    try { next=castExplorationDetectPoison(save,{heroId:hero.id,preparedEntryId:cmd.preparedEntryId,targetId:cmd.targetId},now).save; }
    catch { throw new CampaignError("invalid"); }
  } else if (cmd.type === "utility-resolve-roll") {
    requireRule(!detectTamperedRollPayload(cmd), "invalid");
    const hero = save.party.find((h) => h.ownerId === actor);
    requireRule(hero, "denied");
    const nowMs = Date.parse(now) || Date.now();
    const util = save.exploration?.utilitySpells;
    const pendingReq = util?.pendingRolls.find((r) => r.id === cmd.rollRequestId);
    if (!pendingReq) {
      const resolvedMatch = util?.resolvedRolls.find((r) => r.id === cmd.rollRequestId);
      const canSeeResolved =
        Boolean(resolvedMatch) &&
        (resolvedMatch!.visibility === "public" ||
          resolvedMatch!.authorizedOwnerUserId === actor ||
          resolvedMatch!.actorId === hero.id);
      requireRule(canSeeResolved, "invalid");
      return save;
    }
    requireRule(
      pendingReq.authorizedOwnerUserId === actor || pendingReq.actorId === hero.id,
      "denied",
    );
    if (
      cmd.expectedRollVersion !== undefined &&
      pendingReq.version !== cmd.expectedRollVersion
    ) {
      throw new CampaignError("conflict");
    }
    if (nowMs < pendingReq.availableAtMs) {
      throw new CampaignError("conflict");
    }
    try {
      next = resolveExplorationUtilityRoll(
        save,
        {
          rollRequestId: pendingReq.id,
          requesterUserId: actor,
          requesterRole: "player",
          expectedRollVersion: cmd.expectedRollVersion,
          source: "manual",
          nowMs,
        },
        now,
      );
    } catch {
      throw new CampaignError("invalid");
    }
  } else if (cmd.type === "prepare-action") {
    const hero = save.party.find((h) => h.id === cmd.action.actorId);
    requireRule(hero && hero.ownerId === actor, "denied");
    requireRule(canPreparePartyOutOfCombat(save), "conflict");
    next = options?.executeStoryPreparation ? options.executeStoryPreparation(save,cmd.action,now) : executeOutOfCombatAction(save, cmd.action, now).save;
  } else if (cmd.type === "companion-return-validate-legacy") {
    const comp = (save.companions ?? []).find((c) => c.id === cmd.companionId);
    requireRule(comp, "invalid");
    const ownerHero = save.party.find((h) => h.id === comp.ownerEntityId);
    requireRule(
      ownerHero && (comp.ownerUserId === actor || ownerHero.ownerId === actor),
      "denied",
    );
    const ledgerKey = `coop:legacy-val:${options?.requestKey ?? `${cmd.companionId}:r${save.revision}`}`;
    next = applyStoryLegacyDeathValidation({
      save,
      returnState: getEffectiveStoryCompanionReturnState(save),
      companionId: cmd.companionId,
      ledgerKey,
      validation: {
        deathAtElapsedSeconds: cmd.deathAtElapsedSeconds,
        deathCause: cmd.deathCause,
        bodyState: cmd.bodyState,
        validatedBy: "owner",
        validatedByUserId: actor,
        explicitUserConfirmed: cmd.explicitUserConfirmed,
        ...(cmd.notePt ? { notePt: cmd.notePt } : {}),
      },
      coop: { actingUserId: actor },
      timestamp: now,
    }).save;
  } else if (cmd.type === "companion-return-coop-consent") {
    const comp = (save.companions ?? []).find((c) => c.id === cmd.companionId);
    requireRule(comp, "invalid");
    const ownerHero = save.party.find((h) => h.id === comp.ownerEntityId);
    requireRule(
      ownerHero && (comp.ownerUserId === actor || ownerHero.ownerId === actor),
      "denied",
    );
    const nextReturnState = grantCoopCompanionResurrectionConsent({
      save,
      returnState: getEffectiveStoryCompanionReturnState(save),
      companionId: cmd.companionId,
      spellId: cmd.spellId,
      grantingUserId: actor,
      targetRevision: save.revision + 1,
      timestamp: now,
    });
    next = {
      ...save,
      companionReturnState: nextReturnState,
      revision: save.revision + 1,
      updatedAt: now,
    };
  } else if (cmd.type === "companion-return-coop-ready") {
    const myHero = save.party.find((h) => h.ownerId === actor);
    requireRule(myHero, "denied");
    const comp = (save.companions ?? []).find((c) => c.id === cmd.companionId);
    requireRule(comp, "invalid");
    const nextReturnState = markCoopClockAdvanceReady({
      save,
      returnState: getEffectiveStoryCompanionReturnState(save),
      actionKind: cmd.actionKind,
      companionId: cmd.companionId,
      userId: actor,
      targetRevision: save.revision + 1,
      timestamp: now,
    });
    next = {
      ...save,
      companionReturnState: nextReturnState,
      revision: save.revision + 1,
      updatedAt: now,
    };
  } else if (cmd.type === "companion-return-cleric-resurrect") {
    const casterHero = save.party.find((h) => h.id === cmd.casterHeroId);
    requireRule(casterHero && casterHero.ownerId === actor, "denied");
    requireRule(canPreparePartyOutOfCombat(save), "conflict");
    const ledgerKey = `coop:cleric-res:${options?.requestKey ?? `${cmd.companionId}:${cmd.spellId}:r${save.revision}`}`;
    next = executeStoryClericCompanionResurrection({
      save,
      returnState: getEffectiveStoryCompanionReturnState(save),
      companionId: cmd.companionId,
      casterHeroId: cmd.casterHeroId,
      spellId: cmd.spellId,
      ...(cmd.selectedSource ? { selectedSource: cmd.selectedSource } : {}),
      ledgerKey,
      coop: { actingUserId: actor },
      timestamp: now,
    }).save;
  } else if (cmd.type === "companion-return-temple-service") {
    const comp = (save.companions ?? []).find((c) => c.id === cmd.companionId);
    requireRule(comp, "invalid");
    const ownerHero = save.party.find((h) => h.id === comp.ownerEntityId);
    requireRule(
      ownerHero && (comp.ownerUserId === actor || ownerHero.ownerId === actor),
      "denied",
    );
    requireRule(canPreparePartyOutOfCombat(save), "conflict");
    const ledgerKey = `coop:temple:${options?.requestKey ?? `${cmd.companionId}:${cmd.serviceKind}:r${save.revision}`}`;
    next = executeStoryTempleCompanionService({
      save,
      returnState: getEffectiveStoryCompanionReturnState(save),
      companionId: cmd.companionId,
      serviceKind: cmd.serviceKind,
      paymentMode: cmd.paymentMode,
      ledgerKey,
      coop: {
        actingUserId: actor,
        onlineOtherUserIds: options?.onlineOtherUserIds,
      },
      timestamp: now,
    }).save;
  } else if (cmd.type === "companion-return-buy-diamond") {
    const buyerHero = save.party.find((h) => h.id === cmd.buyerHeroId);
    requireRule(buyerHero && buyerHero.ownerId === actor, "denied");
    requireRule(canPreparePartyOutOfCombat(save), "conflict");
    const ledgerKey = `coop:buy-diamond:${options?.requestKey ?? `${cmd.buyerHeroId}:${cmd.diamondItemId}:r${save.revision}`}`;
    next = executeSanctuaryDiamondPurchase({
      save,
      returnState: getEffectiveStoryCompanionReturnState(save),
      buyerHeroId: cmd.buyerHeroId,
      diamondItemId: cmd.diamondItemId,
      quantity: cmd.quantity,
      ledgerKey,
      coop: { actingUserId: actor },
      timestamp: now,
    }).save;
  } else if (cmd.type === "companion-return-druid-ritual") {
    const ownerHero = save.party.find((h) => h.id === cmd.ownerHeroId);
    requireRule(ownerHero && ownerHero.ownerId === actor, "denied");
    requireRule(canPreparePartyOutOfCombat(save), "conflict");
    const ledgerKey = `coop:druid-24h:${options?.requestKey ?? `${cmd.companionId}:r${save.revision}`}`;
    next = executeDruidReplacementRitual({
      save,
      returnState: getEffectiveStoryCompanionReturnState(save),
      request: {
        companionId: cmd.companionId,
        ownerHeroId: cmd.ownerHeroId,
        newSpeciesId: cmd.newSpeciesId,
        newName: cmd.newName,
        knownTricks: cmd.knownTricks,
        bonusTricks: cmd.bonusTricks,
        confirmedSeparateNewAnimal: cmd.confirmedSeparateNewAnimal,
        ...(cmd.confirmedDuplicateNameIsNewAnimal
          ? { confirmedDuplicateNameIsNewAnimal: true }
          : {}),
        ledgerKey,
      },
      coop: {
        actingUserId: actor,
        onlineOtherUserIds: options?.onlineOtherUserIds,
      },
      timestamp: now,
    }).save;
  } else if (cmd.type === "dcamp-ready") {
    const hero = save.party.find((h) => h.ownerId === actor);
    requireRule(hero, "denied");
    requireRule(save.dynamicCamp?.phase === "planning", "conflict");
    next = setDynamicCampPlayerReady(save, actor, cmd.ready, now);
  } else if (cmd.type === "dcamp-watch-check") {
    const hero = save.party.find((h) => h.ownerId === actor);
    requireRule(hero, "denied");
    requireRule(save.dynamicCamp?.phase === "event_cue", "conflict");
    requireRule(save.dynamicCamp.plan.watchHeroIds.includes(hero.id), "denied");
    next = resolveDynamicCampWatchCheck(
      save,
      {
        heroId: hero.id,
        skillId: cmd.skillId,
        ...(options?.interactiveRolls ? { interactiveRolls: options.interactiveRolls } : {}),
      },
      now,
    );
  } else if (cmd.type === "dcamp-choice") {
    const hero = save.party.find((h) => h.ownerId === actor);
    requireRule(hero, "denied");
    requireRule(save.dynamicCamp?.phase === "event_cue", "conflict");
    next = resolveDynamicCampChoice(
      save,
      {
        choiceId: cmd.choiceId,
        heroId: hero.id,
        ...(options?.interactiveRolls ? { interactiveRolls: options.interactiveRolls } : {}),
      },
      now,
    );
    next=prepareFresh(next);
    if (
      next.dynamicCamp?.phase === "event_combat" &&
      next.dynamicCamp.nightCombat &&
      !hasBlockingPendingRolls(next.dynamicCamp.nightCombat)
    ) {
      const startCombatState = next.dynamicCamp.nightCombat;
      const played = playMonsterTurns(startCombatState, 40, {
        aooMode: "prompt",
        vision: next.dynamicCamp.nightCombatVision,
      });
      if (played !== startCombatState) {
        next = updateDynamicCampCombat(next, played, now);
      }
    }
  } else if (cmd.type === "dcamp-resolve-roll") {
    requireRule(!detectTamperedRollPayload(cmd));
    const pending = save.dynamicCamp?.pendingRoll;
    requireRule(pending && pending.status === "pending", "conflict");
    requireRule(pending.id === cmd.rollRequestId, "conflict");
    if (
      cmd.expectedRollVersion !== undefined &&
      pending.version !== cmd.expectedRollVersion
    ) {
      throw new CampaignError("conflict");
    }
    const auth = authorizeRollResolution({
      request: pending,
      requesterRole: "player",
      requesterUserId: actor,
    });
    requireRule(auth.ok, auth.ok ? "denied" : auth.status === 409 ? "conflict" : "denied");
    const nowMs = Date.parse(now) || Date.now();
    if (nowMs < pending.availableAtMs) {
      throw new CampaignError("conflict");
    }
    next = resolveDynamicCampPendingRoll(
      save,
      {
        rollRequestId: cmd.rollRequestId,
        expectedRollVersion: cmd.expectedRollVersion,
        actorUserId: actor,
        source: "manual",
        nowMs,
        ...(options?.interactiveRolls ? { interactiveRolls: options.interactiveRolls } : {}),
      },
      now,
    );
    next=prepareFresh(next);
    if (
      next.dynamicCamp?.phase === "event_combat" &&
      next.dynamicCamp.nightCombat?.status === "active" &&
      !hasBlockingPendingRolls(next.dynamicCamp.nightCombat)
    ) {
      const startCombatState = next.dynamicCamp.nightCombat;
      const played = playMonsterTurns(startCombatState, 40, {
        aooMode: "prompt",
        vision: next.dynamicCamp.nightCombatVision,
      });
      if (played !== startCombatState) {
        next = updateDynamicCampCombat(next, played, now);
      }
    }
  } else if (cmd.type === "dcamp-act") {
    const nightCombat = save.dynamicCamp?.nightCombat;
    requireRule(
      save.dynamicCamp?.phase === "event_combat" && nightCombat?.status === "active",
      "conflict",
    );
    const isRollAction =
      cmd.action.type === "resolve-roll" || cmd.action.type === "resolve-rolls-batch";
    if (isRollAction) {
      requireRule(!detectTamperedRollPayload(cmd.action));
      const ir = nightCombat.interactiveRolls;
      requireRule(ir?.enabled);
      const reqIds =
        cmd.action.type === "resolve-rolls-batch"
          ? Array.from(new Set(cmd.action.rollRequestIds ?? []))
          : cmd.action.rollRequestId
            ? [cmd.action.rollRequestId]
            : [];
      requireRule(reqIds.length > 0);
      const nowMs = Date.parse(now) || Date.now();
      for (const reqId of reqIds) {
        const lookup = findRollRequest(ir, reqId);
        requireRule(lookup);
        requireRule(
          isPlayerControlledStoryCombatant(nightCombat, save.party, lookup.request.actorId, actor),
          "denied",
        );
        const actorUnit = nightCombat.combatants.find((c) => c.id === lookup.request.actorId);
        const auth = authorizeRollResolution({
          request: lookup.request,
          actorCombatant: actorUnit,
          requesterRole: "player",
          requesterUserId: actor,
        });
        requireRule(auth.ok, auth.ok ? "denied" : auth.status === 409 ? "conflict" : "denied");
        if (lookup.isPending) {
          if (
            cmd.action.expectedRollVersion !== undefined &&
            lookup.request.version !== cmd.action.expectedRollVersion
          ) {
            throw new CampaignError("conflict");
          }
          if (nowMs < lookup.request.availableAtMs) {
            throw new CampaignError("conflict");
          }
        }
      }
      const afterRoll = applyAction(nightCombat, cmd.action, {
        aooMode: "prompt",
        rollResolutionSource: "manual",
        rollResolvedByUserId: actor,
        nowMs,
      });
      let updated = updateDynamicCampCombat(save, afterRoll, now);
      if (
        updated.dynamicCamp?.nightCombat?.status === "active" &&
        !updated.dynamicCamp.nightCombat.pendingAoo &&
        !updated.dynamicCamp.nightCombat.pendingHellfireShield &&
        !hasBlockingPendingRolls(updated.dynamicCamp.nightCombat) &&
        currentActor(updated.dynamicCamp.nightCombat).team === "monsters"
      ) {
        const afterMonsters = playMonsterTurns(updated.dynamicCamp.nightCombat, 40, {
          aooMode: "prompt",
          vision: updated.dynamicCamp.nightCombatVision,
        });
        if (afterMonsters !== updated.dynamicCamp.nightCombat) {
          updated = updateDynamicCampCombat(updated, afterMonsters, now);
        }
      }
      return updated;
    }
    requireRule(!hasBlockingPendingRolls(nightCombat), "conflict");
    const unit = nightCombat.pendingAoo
      ? nightCombat.combatants.find((c) => c.id === nightCombat.pendingAoo!.reactorId)
      : currentActor(nightCombat);
    requireRule(
      unit &&
        unit.team === "party" &&
        unit.ownerId === actor &&
        cmd.action.actorId === unit.id &&
        isPlayerControlledStoryCombatant(nightCombat, save.party, unit.id, actor),
      "denied",
    );
    if (cmd.action.type === "command-companion") {
      const targetComp = nightCombat.combatants.find((c) => c.id === cmd.action.targetId);
      requireRule(
        !unit.companionMeta &&
          targetComp &&
          targetComp.team === "party" &&
          targetComp.ownerId === actor &&
          targetComp.companionMeta?.ownerCombatantId === unit.id,
        "denied",
      );
    }
    requireRule(
      Boolean(nightCombat.pendingAoo) ===
        (cmd.action.type === "aoo" || cmd.action.type === "decline-aoo"),
    );
    {
      const viewerHeroId = unit.companionMeta?.ownerCombatantId ?? unit.id;
      requireRule(
        campaignActionTargetsVisible(
          nightCombat,
          cmd.action,
          save.dynamicCamp.nightCombatVision,
          [viewerHeroId],
        ),
        "denied",
      );
      const { combat: afterPlayer } = resolveCampaignActionWithFogBump({
        combat: nightCombat,
        action: cmd.action,
        vision: save.dynamicCamp.nightCombatVision,
        viewerHeroIds: [viewerHeroId],
        applyOpts: { aooMode: "prompt" },
      });
      let updated = updateDynamicCampCombat(save, afterPlayer, now);
      if (
        updated.dynamicCamp?.nightCombat?.status === "active" &&
        !updated.dynamicCamp.nightCombat.pendingAoo &&
        !updated.dynamicCamp.nightCombat.pendingHellfireShield &&
        !hasBlockingPendingRolls(updated.dynamicCamp.nightCombat) &&
        currentActor(updated.dynamicCamp.nightCombat).team === "monsters"
      ) {
        const afterMonsters = playMonsterTurns(updated.dynamicCamp.nightCombat, 40, {
          aooMode: "prompt",
          vision: updated.dynamicCamp.nightCombatVision,
        });
        if (afterMonsters !== updated.dynamicCamp.nightCombat) {
          updated = updateDynamicCampCombat(updated, afterMonsters, now);
        }
      }
      next = updated;
    }
  } else if (cmd.type === "camp-move") {
    const hero = save.party.find((h) => h.ownerId === actor);
    requireRule(hero, "denied");
    requireRule(save.phase === "chapter_scene" && Boolean(save.activeCamp), "conflict");
    next = moveHeroInCamp(save, hero.id, cmd.destination, now);
  } else if (cmd.type === "camp-stance") {
    const hero = save.party.find((h) => h.ownerId === actor);
    requireRule(hero, "denied");
    requireRule(save.phase === "chapter_scene" && Boolean(save.activeCamp), "conflict");
    next = setHeroStanceInCamp(save, hero.id, cmd.stance, now);
  } else if (cmd.type === "camp-light") {
    const hero = save.party.find((h) => h.ownerId === actor);
    requireRule(hero, "denied");
    requireRule(save.phase === "chapter_scene" && Boolean(save.activeCamp), "conflict");
    next = toggleHeroLightInCamp(save, hero.id, cmd.itemId, cmd.active, now);
  } else if (cmd.type === "camp-perceive") {
    const hero = save.party.find((h) => h.ownerId === actor);
    requireRule(hero, "denied");
    requireRule(
      save.phase === "chapter_scene" && save.activeCamp?.phase === "watch_cue",
      "conflict",
    );
    requireRule(save.activeCamp!.placements[hero.id]?.stance === "watch", "denied");
    next = resolveCampPerception(
      save,
      {
        heroId: hero.id,
        skillId: cmd.skillId,
        ...(cmd.stimulusChoiceId ? { stimulusChoiceId: cmd.stimulusChoiceId } : {}),
        ...(cmd.accessibleBypass ? { accessibleBypass: true } : {}),
      },
      now,
    );
  } else if (cmd.type === "camp-ignore-cue") {
    const hero = save.party.find((h) => h.ownerId === actor);
    const isWatch = Boolean(hero && save.activeCamp?.placements[hero.id]?.stance === "watch");
    requireRule(host || isWatch, "denied");
    requireRule(
      save.phase === "chapter_scene" && save.activeCamp?.phase === "watch_cue",
      "conflict",
    );
    next = ignoreCampCueToAmbush(save, now);
  } else if (cmd.type === "equipment") {
    const hero = save.party.find((h) => h.ownerId === actor);
    requireRule(hero, "denied");
    requireRule(save.phase !== "combat", "conflict");
    next = changeJourneyEquipment(save, hero.id, cmd.equipment, now);
  } else if (cmd.type === "token") {
    const hero = save.party.find((h) => h.ownerId === actor);
    requireRule(hero, "denied");
    requireRule(save.phase !== "combat", "conflict");
    next = changeJourneyToken(save, hero.id, cmd.tokenId, now);
  } else {
    requireRule(host, "denied");
    switch (cmd.type) {
      case "start":
        requireRule(!hasPendingExplorationTrapRolls(save), "conflict");
        requireRule(
          save.phase === "chapter_intro" || save.phase === "chapter_scene",
        );
        next = startChapterCombat(save, save.activeChapterId, now, options?.interactiveRolls);
        break;
      case "retry":
        requireRule(
          save.phase === "combat" &&
            save.activeCombat?.status === "party_lost" &&
            save.checkpoint?.plan,
        );
        next = restartChapterFromCheckpoint(save, now, options?.interactiveRolls);
        break;
      case "chapter":
        requireRule(!hasPendingExplorationTrapRolls(save), "conflict");
        requireRule(
          save.phase === "chapter_complete" &&
            !save.completedChapterIds.includes(cmd.chapterId),
        );
        next = openChapterIntro(save, cmd.chapterId, now);
        break;
      case "advance":
        requireRule(!hasPendingExplorationTrapRolls(save), "conflict");
        next = advance(save, now);
        break;
      case "choice":
        requireRule(!hasPendingExplorationTrapRolls(save), "conflict");
        next = chooseJourneyOption(save, cmd.optionId, now);
        break;
      case "skip":
        requireRule(!hasPendingExplorationTrapRolls(save), "conflict");
        next = skipOptionalEncounter(save, now);
        break;
      case "explore-start":
        requireRule(
          save.phase === "combat" && save.activeCombat?.status === "party_won",
          "conflict",
        );
        next = beginPostCombatExploration(save, now);
        // Idempotente: se já entrou automaticamente na exploração deste encontro, não falha nem reinicia.
        if (next === save) return save;
        break;
      case "camp-watch":
        requireRule(
          save.phase === "chapter_scene" && save.activeCamp?.phase === "setup",
          "conflict",
        );
        next = startCampNightWatch(save, now);
        break;
      case "camp-evade":
        requireRule(
          save.phase === "chapter_scene" &&
            save.activeCamp?.phase === "alerted" &&
            save.activeCamp.partyAlerted,
          "conflict",
        );
        next = evadeCampEncounter(save, now);
        break;
      case "dcamp-open":
        next = openDynamicCamp(save, now, { proposerUserId: actor });
        break;
      case "dcamp-plan":
        requireRule(save.dynamicCamp?.phase === "planning", "conflict");
        next = updateDynamicCampPlan(save, cmd.patch, now);
        break;
      case "dcamp-confirm":
        requireRule(save.dynamicCamp?.phase === "planning", "conflict");
        next = confirmDynamicCampNight(save, now, {
          ...(options?.interactiveRolls ? { interactiveRolls: options.interactiveRolls } : {}),
        });
        break;
      case "dcamp-retry":
        requireRule(
          save.dynamicCamp?.phase === "event_combat" &&
            save.dynamicCamp.nightCombat?.status === "party_lost",
          "conflict",
        );
        next = retryDynamicCampCombat(save, now, {
          ...(options?.interactiveRolls ? { interactiveRolls: options.interactiveRolls } : {}),
        });
        next=prepareFresh(next);
        if (
          next.dynamicCamp?.nightCombat?.status === "active" &&
          !hasBlockingPendingRolls(next.dynamicCamp.nightCombat)
        ) {
          const played = playMonsterTurns(next.dynamicCamp.nightCombat, 40, {
            aooMode: "prompt",
            vision: next.dynamicCamp.nightCombatVision,
          });
          if (played !== next.dynamicCamp.nightCombat) {
            next = updateDynamicCampCombat(next, played, now);
          }
        }
        break;
      case "dcamp-accept-defeat":
        requireRule(
          save.dynamicCamp?.phase === "event_combat" &&
            save.dynamicCamp.nightCombat?.status === "party_lost",
          "conflict",
        );
        next = acceptDynamicCampDefeat(save, now);
        break;
      case "dcamp-resume-rest":
        requireRule(save.dynamicCamp?.phase === "post_event", "conflict");
        next = resumeDynamicCampRest(save, now, {
          ...(options?.interactiveRolls ? { interactiveRolls: options.interactiveRolls } : {}),
        });
        break;
      case "dcamp-close":
        requireRule(Boolean(save.dynamicCamp), "conflict");
        next = closeDynamicCamp(save, now);
        break;
      default:
        throw new CampaignError("invalid");
    }
    next=prepareFresh(next);
    if (
      (cmd.type === "start" || cmd.type === "retry") &&
      next !== save &&
      next.activeCombat
    ) {
      const start = next.activeCombat;
      requireRule(
        next.party.every((h) =>
          start.combatants.some(
            (c) => c.id === h.id && c.ownerId === h.ownerId,
          ),
        ),
      );
      if (!hasBlockingPendingRolls(start)) {
        const played = playMonsterTurns(start, 40, {
          aooMode: "prompt",
          vision: next.activeCombatVision,
        });
        if (played !== start) next = updateActiveCombat(next, played, now);
      }
    }
  }
  next=prepareFresh(next);
  requireRule(next !== save);
  return next;
}

export function expireCoopPendingRolls(
  save: CampaignSaveV1,
  nowMs: number,
  nowIso: string,
  options?: { interactiveRolls?: InteractiveRollConfig; prepareFreshStoryCombat?: StoryFreshCombatHook },
): { save: CampaignSaveV1; changed: boolean } {
  if (save.dynamicCamp) {
    const expCamp = expireDynamicCampPendingRolls(save, nowMs, nowIso, options);
    if (!expCamp.changed) return { save, changed: false };
    let updated = expCamp.save;
    if (
      updated.dynamicCamp?.phase === "event_combat" &&
      updated.dynamicCamp.nightCombat?.status === "active" &&
      !updated.dynamicCamp.nightCombat.pendingAoo &&
      !updated.dynamicCamp.nightCombat.pendingHellfireShield &&
      !hasBlockingPendingRolls(updated.dynamicCamp.nightCombat) &&
      currentActor(updated.dynamicCamp.nightCombat).team === "monsters"
    ) {
      const afterMonsters = playMonsterTurns(updated.dynamicCamp.nightCombat, 40, {
        aooMode: "prompt",
        vision: updated.dynamicCamp.nightCombatVision,
      });
      if (afterMonsters !== updated.dynamicCamp.nightCombat) {
        updated = updateDynamicCampCombat(updated, afterMonsters, nowIso);
      }
    }
    return { save: updated, changed: true };
  }
  let updated = save;
  let changed = false;

  if (updated.phase === "combat" && updated.activeCombat?.status === "active") {
    const exp = expirePendingRolls(updated.activeCombat, nowMs, { aooMode: "prompt" });
    if (exp.changed) {
      updated = updateActiveCombat(updated, exp.combat, nowIso);
      changed = true;
      if (
        updated.activeCombat?.status === "active" &&
        !updated.activeCombat.pendingAoo &&
        !updated.activeCombat.pendingHellfireShield &&
        !hasBlockingPendingRolls(updated.activeCombat) &&
        currentActor(updated.activeCombat).team === "monsters"
      ) {
        const afterMonsters = playMonsterTurns(updated.activeCombat, 40, {
          aooMode: "prompt",
          vision: updated.activeCombatVision,
        });
        if (afterMonsters !== updated.activeCombat) {
          updated = updateActiveCombat(updated, afterMonsters, nowIso);
        }
      }
    }
  }

  const expExplore = expireExplorationPendingRolls(updated, nowMs, nowIso);
  if (expExplore.changed) {
    updated = expExplore.save;
    changed = true;
  }

  const expUtility = expireExplorationUtilityRolls(updated, nowMs, nowIso);
  if (expUtility.changed) {
    updated = expUtility.save;
    changed = true;
  }

  return { save: updated, changed };
}

function sanitizeExplorationRollForPlayer(
  req: NonNullable<NonNullable<CampaignSaveV1["exploration"]>["pendingRolls"]>[number],
) {
  const cloned = structuredClone(req);
  cloned.continuation = {
    kind: req.continuation.kind,
  } as typeof req.continuation;
  if (cloned.dcVisibility !== "public") {
    delete cloned.dc;
    if (cloned.result && req.status === "pending") {
      delete cloned.result.dc;
    }
  }
  return cloned;
}

function sanitizeExplorationForCoopPlayer(
  exploration: CampaignSaveV1["exploration"],
  viewer: { viewerUserId: string; viewerHeroId: string | null },
): CampaignSaveV1["exploration"] {
  if (!exploration) return exploration;
  const safeTargets: typeof exploration.targets = {};
  for (const [tid, rec] of Object.entries(exploration.targets)) {
    const safeRolls: typeof rec.rolls = {};
    for (const [k, r] of Object.entries(rec.rolls)) {
      safeRolls[k] = { ...structuredClone(r), seed: 0 };
    }
    safeTargets[tid] = {
      ...structuredClone(rec),
      rolls: safeRolls,
    };
  }
  const safeUtility = sanitizeExplorationUtilityStateForViewer(exploration.utilitySpells, {
    viewerRole: "player",
    viewerUserId: viewer.viewerUserId,
    viewerHeroId: viewer.viewerHeroId,
  });
  return {
    ...structuredClone(exploration),
    campaignSeed: 0,
    targets: safeTargets,
    ...(exploration.pendingRolls
      ? { pendingRolls: exploration.pendingRolls.map(sanitizeExplorationRollForPlayer) }
      : {}),
    ...(exploration.resolvedRolls
      ? { resolvedRolls: exploration.resolvedRolls.map(sanitizeExplorationRollForPlayer) }
      : {}),
    ...(exploration.pendingTrapRolls
      ? { pendingTrapRolls: exploration.pendingTrapRolls.map(sanitizeExplorationRollForPlayer) }
      : {}),
    ...(exploration.resolvedTrapRolls
      ? { resolvedTrapRolls: exploration.resolvedTrapRolls.map(sanitizeExplorationRollForPlayer) }
      : {}),
    ...(safeUtility ? { utilitySpells: safeUtility } : {}),
  };
}

/**
 * Projeta o estado autoritativo da campanha cooperativa para um jogador específico,
 * removendo inimigos ocultos, seed/rngState e estado bruto de visão quando Cloud of War estiver ativo.
 */
export function projectCoopStateForPlayer(
  save: CampaignSaveV1,
  actorId: string,
): {
  progress: Progress;
  combatVision: ViewerVisionProjection | null;
  currentActorHidden: boolean;
  activeLightIds: HeroLightItemId[];
  campVision: ViewerVisionProjection | null;
  campCue: EphemeralCueBroadcast | null;
} {
  const baseProgress = snapshot(save).progress;
  // Source IDs and private checkpoint copies are server-only. The camp displays
  // only the mechanical snapshots of the active group, not the reserve roster.
  delete baseProgress.companionSources;
  if (baseProgress.postCombat) baseProgress.postCombat = projectPostCombatForViewer(baseProgress.postCombat);
  if (baseProgress.checkpoint) {
    const {
      companionsSnapshot: _compSnap,
      companionReturnStateSnapshot: _retSnap,
      partyVitalsSnapshot: _vitalsSnap,
      journeyClockSnapshot: _clockSnap,
      journeyResourcesSnapshot: _resSnap,
      ...safeCheckpoint
    } = baseProgress.checkpoint;
    void _compSnap;
    void _retSnap;
    void _vitalsSnap;
    void _clockSnap;
    void _resSnap;
    baseProgress.checkpoint = safeCheckpoint;
  }
  if (baseProgress.companions) {
    baseProgress.companions = baseProgress.companions
      .filter(c => save.party.some(h => h.id === c.ownerEntityId))
      .map(sanitizeStoryCompanionProjection);
  }
  if (baseProgress.companionReturnState) {
    const visibleCompIds = new Set((baseProgress.companions ?? []).map((c) => c.id));
    baseProgress.companionReturnState = projectStoryCompanionReturnStateForParty(
      baseProgress.companionReturnState,
      visibleCompIds,
    );
  }
  const myHero = save.party.find((h) => h.ownerId === actorId) ?? null;
  if (baseProgress.exploration) {
    baseProgress.exploration = sanitizeExplorationForCoopPlayer(baseProgress.exploration, {
      viewerUserId: actorId,
      viewerHeroId: myHero?.id ?? null,
    });
  }
  if (baseProgress.dynamicCamp) {
    baseProgress.dynamicCamp =
      sanitizeDynamicCampForCoopViewer(baseProgress.dynamicCamp, {
        viewerUserId: actorId,
        controlledHeroIds: myHero ? [myHero.id] : [],
      }) ?? null;
  }

  if (save.dynamicCamp?.phase === "event_combat" && save.dynamicCamp.nightCombat) {
    const projectedNight = projectCampaignCombatForViewer({
      combat: save.dynamicCamp.nightCombat,
      vision: save.dynamicCamp.nightCombatVision,
      viewerHeroIds: myHero ? [myHero.id] : [],
      viewerUserId: actorId,
      stripSecrets: true,
    });
    return {
      progress: {
        ...baseProgress,
        dynamicCamp: {
          ...baseProgress.dynamicCamp!,
          nightCombat: projectedNight.combat,
          nightCombatVision: null,
        },
      },
      combatVision: projectedNight.vision,
      currentActorHidden: projectedNight.currentActorHidden,
      activeLightIds: myHero && save.dynamicCamp.nightCombatVision?.enabled
        ? getHeroActiveLightIds(save.dynamicCamp.nightCombatVision, myHero.id)
        : [],
      campVision: null,
      campCue: null,
    };
  }

  if (save.phase === "combat" && save.activeCombat) {
    const projected = projectCampaignCombatForViewer({
      combat: save.activeCombat,
      vision: save.activeCombatVision,
      viewerHeroIds: myHero ? [myHero.id] : [],
      viewerUserId: actorId,
      stripSecrets: true,
    });
    return {
      progress: {
        ...baseProgress,
        activeCombat: projected.combat,
        activeCombatVision: null,
      },
      combatVision: projected.vision,
      currentActorHidden: projected.currentActorHidden,

      activeLightIds:
        save.activeCombatVision?.enabled && myHero
          ? getHeroActiveLightIds(save.activeCombatVision, myHero.id)
          : [],
      campVision: null,
      campCue: null,
    };
  }

  // Mesmo fora de phase === "combat", nunca vazar seed/rngState/continuations se houver activeCombat residual
  if (baseProgress.activeCombat) {
    baseProgress.activeCombat = projectCampaignCombatForViewer({
      combat: baseProgress.activeCombat,
      vision: null,
      viewerHeroIds: myHero ? [myHero.id] : [],
      viewerUserId: actorId,
      stripSecrets: true,
    }).combat;
  }

  const stage = journeyStage(save);
  if (save.phase === "chapter_scene" && stage?.kind === "camp" && save.activeCamp) {
    const camp = save.activeCamp;
    const campVision = projectCampVisionForViewer(stage, camp, save.party, {
      mode: "individual",
      viewerHeroId: myHero?.id ?? null,
    });
    const campCue = projectCampCueForViewer(camp, myHero ? [myHero.id] : [], false);
    const activeLightIds = myHero
      ? getHeroActiveLightIds(camp.vision, myHero.id)
      : [];
    const viewerEligibleForCue = Boolean(
      myHero && camp.activeCue?.eligibleHeroIds.includes(myHero.id),
    );
    const safeCamp = {
      ...camp,
      seed: 0,
      // Hide cue details from sleeping/non-watch players; strip raw vision state & secret enemies
      activeCue: viewerEligibleForCue ? camp.activeCue : null,
      revealedEnemies:
        camp.phase === "alerted" || camp.phase === "ambush_ready"
          ? camp.revealedEnemies
          : [],
      vision: {
        ...camp.vision,
        exploredByKey: {},
      },
    };
    return {
      progress: {
        ...baseProgress,
        activeCamp: safeCamp,
      },
      combatVision: null,
      currentActorHidden: false,
      activeLightIds,
      campVision,
      campCue,
    };
  }

  return {
    progress: baseProgress,
    combatVision: null,
    currentActorHidden: false,
    activeLightIds: [],
    campVision: null,
    campCue: null,
  };
}

export function settlements(before: CampaignSaveV1, after: CampaignSaveV1) {
  if (
    after.activeCombat?.status !== "party_won" ||
    before.activeCombat?.status === "party_won" ||
    isActivePostCombatSecondaryEncounter(before)
  )
    return [];
  const cp = after.checkpoint;
  requireRule(
    cp?.plan && after.lastEncounterSummary?.rewardNewlyGranted,
    "conflict",
  );
  const encounterId = cp.plan.encounterId;
  return cp.partySnapshot.map((hero) => {
    const updated = after.party.find((h) => h.id === hero.id);
    requireRule(
      updated && hero.ownerId && updated.ownerId === hero.ownerId,
      "incompatible",
    );
    const bag = [...(updated.bag ?? [])];
    for (const item of hero.bag ?? []) {
      const i = bag.indexOf(item);
      if (i !== -1) bag.splice(i, 1);
    }
    return {
      userId: hero.ownerId,
      heroId: hero.id,
      encounterId,
      xp: updated.xp - hero.xp,
      loot: bag,
    };
  });
}
