import { playMonsterTurns } from "@/lib/ai/tactics";
import { parseCampaignSettings } from "@/lib/campaign/adaptive";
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
import { isSavedAdaptivePlan } from "@/lib/campaign/encounter";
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
  applyExplorationOutcome,
  expireExplorationPendingRolls,
  getExplorationTarget,
  hasPendingExplorationTrapRolls,
  parseExplorationState,
  requestExplorationCheck,
  resolveExplorationPendingRoll,
  resolveExplorationTrapRoll,
} from "@/lib/campaign/exploration";
import {
  beginPostCombatExploration,
  interactInPostCombat,
  moveHeroInPostCombat,
  projectPostCombatForViewer,
  reactToPostCombatSense,
  searchAreaInPostCombat,
  type PostCombatSense,
} from "@/lib/campaign/post-combat";
import type { CampaignSaveV1, CampaignSettings } from "@/lib/campaign/types";
import type { EphemeralCueBroadcast, HeroSceneStance } from "@/lib/tabletop/scene";
import type { ViewerVisionProjection } from "@/lib/rules/vision";
import { canAccessChapter, getCampaignChapter } from "@/lib/campaign/valdoria";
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
import type { CharacterBuild, CombatAction, Position } from "@/lib/rules/types";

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
  if (p.companions !== undefined) {
    const validatedCompanions = parseStoryCompanions(p.companions, allMemberHeroes, {
      strict: true,
      requireOwnerUserMatch: true,
    });
    requireRule(validatedCompanions !== null, "incompatible");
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
        cp.plan.seed === combat.seed &&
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
  return save;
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
): CharacterBuild {
  requireRule(isValidCampaignHero(source));
  // Imported official characters are validated above; pilot-only class options apply only to generated heroes.
  const cloned = structuredClone(source);
  return {
    ...cloned,
    id,
    ownerId,
    bag: cloned.bag ? [...cloned.bag] : [],
  };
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
    save.phase !== "combat" && !save.activeCombat && !save.checkpoint,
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
  const nextParty = selected.map((person) => person.hero ?? generate(person, level));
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
  | { type: "act"; action: CombatAction };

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
      requireRule(save.activeCombat?.status === "party_won");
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
  options?: { interactiveRolls?: InteractiveRollConfig },
): CampaignSaveV1 {
  let next: CampaignSaveV1;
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
        Boolean(save.postCombat?.active),
      "conflict",
    );
    next = interactInPostCombat(save, hero.id, cmd.targetId, now);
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
      default:
        throw new CampaignError("invalid");
    }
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
  requireRule(next !== save);
  return next;
}

export function expireCoopPendingRolls(
  save: CampaignSaveV1,
  nowMs: number,
  nowIso: string,
): { save: CampaignSaveV1; changed: boolean } {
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
  if (baseProgress.checkpoint?.companionsSnapshot) {
    const { companionsSnapshot: _snapshot, ...safeCheckpoint } = baseProgress.checkpoint;
    void _snapshot;
    baseProgress.checkpoint = safeCheckpoint;
  }
  if (baseProgress.companions) {
    baseProgress.companions = baseProgress.companions
      .filter(c => save.party.some(h => h.id === c.ownerEntityId))
      .map(sanitizeStoryCompanionProjection);
  }
  if (baseProgress.exploration) {
    baseProgress.exploration = sanitizeExplorationForCoopPlayer(baseProgress.exploration);
  }
  const myHero = save.party.find((h) => h.ownerId === actorId) ?? null;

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
    before.activeCombat?.status === "party_won"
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
