import { trapSearchInsight } from "@/lib/rules/spells/p8-utility";
import { getSkillLabel } from "@/lib/data/srd";
import { combatantFromBuild, findSkillLine, summarizeBuild } from "@/lib/game/build-character";
import {
  SAVE_LABEL,
  applyReflexDamageWithEvasion,
  effectiveSaveBreakdown,
  immunityReasonForSave,
  resolveSavingThrow,
} from "@/lib/rules/checks";
import {
  DEFAULT_INTERACTIVE_ROLL_TIMEOUT_MS,
  INTERACTIVE_ROLL_SCHEMA_VERSION,
  formatFallbackNoticePt,
  type PendingRollRequest,
} from "@/lib/rules/interactive-rolls";
import { publicAc } from "@/lib/rules/combat/engine";
import { applyHeroVitalsToCombatant } from "@/lib/game/gm-campaign/engine";
import { canAct, isImmuneToCriticalHits, isHelpless, hasCondition } from "@/lib/rules/conditions";
import { resolveHighestApplicableDr } from "@/lib/rules/ability-damage";
import { absorbTemporaryHp } from "@/lib/rules/temporary-hp";
import { resolveOpposedCheck } from "@/lib/rules/combat/maneuvers";
import { createRng, rollD20, rollDice, rollDie, type Rng } from "@/lib/rules/dice";
import type { CharacterBuild, CheckOutcome, Condition, HeroVitals } from "@/lib/rules/types";
import { journeyProgress, journeyStage, startJourneyEncounter } from "../journey";
import { computeUnbuffedBaseMaxHp } from "../journey-resources";
import type { CampaignDifficulty, CampaignJourneyProgress, CampaignSaveV1 } from "../types";
import { FIRST_CHAPTER_ID, getCampaignChapter } from "../valdoria";
import {
  CH01_COMPLETE_STAGE_ID,
  EXPLORATION_TARGETS,
  PERCEPTION_SIGNALS,
  getExplorationTarget,
  getPerceptionSignal,
} from "./catalog";
import {
  EXPLORATION_VERSION,
  type ExplorationSkill,
  type CampaignExplorationState,
  type ExplorationActionEligibility,
  type ExplorationActionSpec,
  type ExplorationContextView,
  type ExplorationEffect,
  type ExplorationJournalEntry,
  type ExplorationLocation,
  type ExplorationRoll,
  type ExplorationStageFlag,
  type ExplorationTargetRecord,
  type ExplorationTargetRoute,
  type ExplorationTargetSpec,
  type ExplorationTrapHeroOutcome,
  type ExplorationTrapResolution,
  type ExplorationTrapSpec,
  type ObserverSignalState,
  type PerceptionSignalOption,
  type PerceptionSignalSpec,
  type PublicPerceptionSignalView,
  type SignalOccurrence,
} from "./types";

export const DEFAULT_LOCAL_PARTICIPANT_ID = "local-player" as const;

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

const DIFFICULTY_DC_MOD: Record<CampaignDifficulty, number> = {
  explorer: -2,
  adventurer: 0,
  heroic: 2,
  nightmare: 3,
};

function isSafeParticipantId(id: string): boolean {
  return id.length > 0 && id.length <= 128 && !FORBIDDEN_KEYS.has(id);
}

function nowIso(timestamp?: string): string {
  return timestamp ?? new Date().toISOString();
}

function bumpSave(
  save: CampaignSaveV1,
  patch: Partial<CampaignSaveV1>,
  timestamp?: string,
): CampaignSaveV1 {
  return {
    ...save,
    ...patch,
    revision: save.revision + 1,
    updatedAt: nowIso(timestamp),
  };
}

/** Hash determinístico FNV-1a de 32 bits, sempre retornando inteiro sem sinal não nulo. */
export function hashExplorationSeed(baseSeed: number, ...parts: string[]): number {
  let h = (0x811c9dc5 ^ (baseSeed >>> 0)) >>> 0;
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

export function deriveCampaignSeed(save: CampaignSaveV1, explicitSeed?: number): number {
  if (save.exploration?.campaignSeed) return save.exploration.campaignSeed;
  if (
    explicitSeed !== undefined &&
    Number.isSafeInteger(explicitSeed) &&
    explicitSeed > 0
  ) {
    return explicitSeed >>> 0;
  }
  return hashExplorationSeed(
    0x5a17d20,
    save.campaignId,
    save.party.map((hero) => hero.id).join(","),
    save.updatedAt,
  );
}

function ensureExplorationState(
  save: CampaignSaveV1,
  explicitSeed?: number,
): CampaignExplorationState {
  if (save.exploration) {
    return {
      version: EXPLORATION_VERSION,
      campaignSeed: save.exploration.campaignSeed,
      targets: structuredClone(save.exploration.targets),
      ...(save.exploration.signals
        ? { signals: structuredClone(save.exploration.signals) }
        : {}),
      ...(save.exploration.pendingRolls
        ? { pendingRolls: structuredClone(save.exploration.pendingRolls) }
        : {}),
      ...(save.exploration.resolvedRolls
        ? { resolvedRolls: structuredClone(save.exploration.resolvedRolls) }
        : {}),
      ...(save.exploration.pendingTrapRolls
        ? { pendingTrapRolls: structuredClone(save.exploration.pendingTrapRolls) }
        : {}),
      ...(save.exploration.resolvedTrapRolls
        ? { resolvedTrapRolls: structuredClone(save.exploration.resolvedTrapRolls) }
        : {}),
    };
  }
  return {
    version: EXPLORATION_VERSION,
    campaignSeed: deriveCampaignSeed(save, explicitSeed),
    targets: {},
  };
}

/**
 * Verdadeiro quando existe ao menos uma resistência de armadilha de exploração pendente.
 * Bloqueia avanço de cena/capítulo/combate para impedir bypass de armadilhas.
 */
export function hasPendingExplorationTrapRolls(save: CampaignSaveV1): boolean {
  return Boolean(save.exploration?.pendingTrapRolls?.some((r) => r.status === "pending"));
}

/**
 * Cancela explicitamente (com `status: "cancelled"` e histórico em `resolvedRolls`) pedidos
 * de perícia de exploração que se tornaram inválidos (alvo fora do estágio atual, herói removido
 * ou alvo/actorKey já resolvido), preservando TODOS os demais pedidos válidos, armadilhas e históricos.
 */
export function reconcileExplorationPendingRolls(
  save: CampaignSaveV1,
  nowMs?: number,
  timestamp?: string,
): CampaignSaveV1 {
  const pending = save.exploration?.pendingRolls ?? [];
  if (pending.length === 0) return save;

  const location = getCurrentExplorationLocation(save);
  const kept: PendingRollRequest[] = [];
  const newlyCancelled: PendingRollRequest[] = [];
  const tsMs = nowMs ?? (timestamp ? Date.parse(timestamp) || Date.now() : Date.now());

  for (const req of pending) {
    if (req.status !== "pending" || req.continuation.kind !== "exploration-skill-check") {
      kept.push(req);
      continue;
    }
    const cont = req.continuation;
    const target = getExplorationTarget(cont.targetId);
    const hero = save.party.find((h) => h.id === cont.characterId);
    const record = save.exploration?.targets[cont.targetId];
    let cancelReason: string | null = null;
    if (!target || !location || target.chapterId !== location.chapterId || target.stageId !== location.stageId) {
      cancelReason = "stage-changed";
    } else if (!hero) {
      cancelReason = "hero-missing";
    } else if (record?.rolls[cont.actorKey] || record?.resolved || record?.route) {
      cancelReason = "already-resolved";
    }
    if (cancelReason) {
      newlyCancelled.push({
        ...req,
        status: "cancelled",
        cancelReason,
        resolvedAtMs: tsMs,
        version: req.version + 1,
      });
    } else {
      kept.push(req);
    }
  }

  if (newlyCancelled.length === 0) return save;
  const exploration = ensureExplorationState(save);
  exploration.pendingRolls = kept;
  exploration.resolvedRolls = [...(exploration.resolvedRolls ?? []), ...newlyCancelled].slice(-24);
  return bumpSave(save, { exploration }, timestamp ?? new Date(tsMs).toISOString());
}

export function partyLevelTierModifier(party: readonly CharacterBuild[]): number {
  if (party.length === 0) return 0;
  const average = Math.round(
    party.reduce((sum, hero) => sum + Math.max(1, Math.min(20, hero.level)), 0) / party.length,
  );
  if (average <= 4) return 0;
  if (average <= 9) return 2;
  if (average <= 14) return 4;
  return 6;
}

export function effectiveDifficulty(save: CampaignSaveV1): CampaignDifficulty {
  return save.settings?.difficulty ?? "adventurer";
}

export function computeActionDc(action: ExplorationActionSpec, save: CampaignSaveV1): number {
  if (action.check.kind === "opposed") {
    return 10 + action.check.opponentBonus;
  }
  const difficulty = effectiveDifficulty(save);
  const diffMod = DIFFICULTY_DC_MOD[difficulty];
  const tierMod = partyLevelTierModifier(save.party);
  return Math.max(5, action.check.base + diffMod + tierMod);
}

function buildDcSnapshot(
  target: ExplorationTargetSpec,
  save: CampaignSaveV1,
): Record<string, number> {
  const snapshot: Record<string, number> = {};
  for (const action of target.actions) {
    if (action.check.kind === "dc") {
      snapshot[action.id] = computeActionDc(action, save);
    }
  }
  return snapshot;
}

export function getCurrentExplorationLocation(save: CampaignSaveV1): ExplorationLocation | null {
  if (save.phase === "combat") return null;
  if (save.phase === "chapter_scene") {
    const progress = journeyProgress(save);
    const stage = journeyStage(save);
    if (!progress || !stage || progress.completed) return null;
    return { chapterId: save.activeChapterId, stageId: stage.id };
  }
  if (
    save.phase === "chapter_complete" &&
    save.activeChapterId === FIRST_CHAPTER_ID &&
    save.completedChapterIds.includes(FIRST_CHAPTER_ID)
  ) {
    return { chapterId: FIRST_CHAPTER_ID, stageId: CH01_COMPLETE_STAGE_ID };
  }
  return null;
}

function hasStoryOrExplorationEvent(save: CampaignSaveV1, eventId: string): boolean {
  for (const progress of Object.values(save.journeys ?? {})) {
    if (progress.events.includes(eventId)) return true;
  }
  for (const record of Object.values(save.exploration?.targets ?? {})) {
    if (record.resolvedEventIds.includes(eventId)) return true;
  }
  return false;
}

function hasConfirmedSignalForParticipant(
  save: CampaignSaveV1,
  signalId: string,
  participantId: string,
): boolean {
  const signals = save.exploration?.signals;
  if (!signals) return false;
  for (const occurrence of Object.values(signals)) {
    if (occurrence.signalId !== signalId) continue;
    const observer = occurrence.observers[participantId];
    if (observer && (observer.status === "confirmed" || observer.status === "resolved")) {
      return true;
    }
  }
  return false;
}

function checkStageFlag(save: CampaignSaveV1, flag: ExplorationStageFlag): boolean {
  if (flag === "optional-encounter-ready") {
    if (save.phase !== "chapter_scene") return false;
    const progress = journeyProgress(save);
    const stage = journeyStage(save);
    if (!progress || progress.completed || stage?.kind !== "encounter" || !stage.optional) {
      return false;
    }
    if (progress.rewards[stage.encounter.id]) return false;
    if ((progress.encounterAttempts[stage.encounter.id] ?? 0) > 0) return false;
    if (save.activeCombat || save.checkpoint) return false;
    return true;
  }
  return false;
}

export function isTargetAvailable(
  save: CampaignSaveV1,
  target: ExplorationTargetSpec,
  participantId: string = DEFAULT_LOCAL_PARTICIPANT_ID,
): boolean {
  const location = getCurrentExplorationLocation(save);
  if (!location) return false;
  if (target.chapterId !== location.chapterId || target.stageId !== location.stageId) {
    return false;
  }
  if (target.requiredStageFlag && !checkStageFlag(save, target.requiredStageFlag)) {
    return false;
  }
  if (target.visibility === "public") return true;

  const existingRecord = save.exploration?.targets[target.id];
  if (existingRecord?.resolved) return true;

  if (!target.unlockCondition) return false;
  if (target.unlockCondition.kind === "story-event") {
    return hasStoryOrExplorationEvent(save, target.unlockCondition.id);
  }
  if (target.unlockCondition.kind === "confirmed-signal") {
    return hasConfirmedSignalForParticipant(save, target.unlockCondition.id, participantId);
  }
  return false;
}

export function signalOccurrenceId(signal: Pick<PerceptionSignalSpec, "id" | "version">): string {
  return `sig:${signal.id}:v${signal.version}`;
}

export function getSkillName(skillId: string): string {
  return getSkillLabel(skillId);
}

function effectEventId(effect: ExplorationEffect): string | undefined {
  if (
    effect.kind === "discovery" ||
    effect.kind === "avoid-optional-encounter" ||
    effect.kind === "proceed-optional-encounter"
  ) {
    return effect.eventId;
  }
  if (effect.kind === "hint") {
    return effect.clueId;
  }
  return undefined;
}

function effectJournalInfo(
  action: ExplorationActionSpec,
  roll: ExplorationRoll,
): { title: string; text: string; eventId?: string } {
  const effect = roll.success ? action.onSuccess : action.onFailure;
  if (effect.kind === "none") {
    return {
      title: action.label,
      text: effect.text,
    };
  }
  return {
    title: effect.journalTitle,
    text: effect.text,
    eventId: effectEventId(effect),
  };
}

export function getExplorationJournal(save: CampaignSaveV1): ExplorationJournalEntry[] {
  const targets = save.exploration?.targets;
  if (!targets) return [];

  const entries: ExplorationJournalEntry[] = [];
  for (const record of Object.values(targets)) {
    const spec = getExplorationTarget(record.targetId);
    if (!spec) continue;
    const viaSignal = spec.unlockCondition?.kind === "confirmed-signal";
    for (const [actorKey, roll] of Object.entries(record.rolls)) {
      const action = spec.actions.find((item) => item.id === roll.actionId);
      if (!action) continue;
      const info = effectJournalInfo(action, roll);
      const trapSummary = roll.trapResolution
        ? ` ${roll.trapResolution.trapName} disparou: ${roll.trapResolution.outcomes
            .map(
              (o) =>
                `${o.characterName} (${o.attack ? `${o.attack.hit ? "atingido" : "errou"}${o.attack.critical ? " (crítico)" : ""}: ${o.check.total} vs CA ${o.check.dc}` : `${o.check.status === "success" ? "resistiu" : "falhou"} ${o.check.total} vs CD ${o.check.dc}`}, −${o.damageDealt} PV → ${o.hpAfter} PV${
                  o.evasionApplied === "evasion"
                    ? ", Evasão"
                    : o.evasionApplied === "improved-evasion"
                      ? ", Evasão Aprimorada"
                      : ""
                })`,
            )
            .join("; ")}.`
        : "";
      entries.push({
        id: `${record.targetId}:${actorKey}`,
        chapterId: record.chapterId,
        stageId: record.stageId,
        targetId: record.targetId,
        targetLabel: spec.label,
        title: info.title,
        text: `${info.text}${trapSummary}`,
        characterId: roll.characterId,
        characterName: roll.characterName,
        skillId: roll.skillId,
        skillName: getSkillName(roll.skillId),
        d20: roll.d20,
        bonus: roll.bonus,
        total: roll.total,
        dc: roll.dc,
        success: roll.success,
        eventId: info.eventId,
        rolledAt: roll.rolledAt,
        viaSignal,
        ...(roll.adaptationNote ? { adaptationNote: roll.adaptationNote } : {}),
        ...(roll.trapResolution ? { trapResolution: roll.trapResolution } : {}),
      });
    }
  }

  return entries.sort((a, b) => a.rolledAt.localeCompare(b.rolledAt));
}

/**
 * Retorna exclusivamente os alvos públicos ou legitimamente desbloqueados na cena atual.
 * Nunca expõe alvos ocultos, contadores de segredos ou metadados de descobertas bloqueadas.
 */
export function getExplorationContext(
  save: CampaignSaveV1,
  participantId: string = DEFAULT_LOCAL_PARTICIPANT_ID,
): ExplorationContextView {
  const location = getCurrentExplorationLocation(save);
  const targets = location
    ? EXPLORATION_TARGETS.filter((target) => isTargetAvailable(save, target, participantId))
    : [];

  const records: Record<string, ExplorationTargetRecord> = {};
  let pendingRouteTargetId: string | null = null;
  for (const target of targets) {
    const record = save.exploration?.targets[target.id];
    if (record) {
      records[target.id] = record;
      if (record.route && !record.route.applied && !pendingRouteTargetId) {
        pendingRouteTargetId = target.id;
      }
    }
  }

  return {
    location,
    targets,
    records,
    pendingRouteTargetId,
    journal: getExplorationJournal(save),
  };
}

function matchesExplorationPendingSlot(
  item: PendingRollRequest,
  targetId: string,
  actorKey: string,
): boolean {
  if (item.status !== "pending") return false;
  if (
    item.continuation.kind === "exploration-skill-check" &&
    typeof item.continuation.targetId === "string" &&
    typeof item.continuation.actorKey === "string"
  ) {
    return item.continuation.targetId === targetId && item.continuation.actorKey === actorKey;
  }
  // Projeção sanitizada do cliente Coop (`continuation: { kind }`): usa o `groupId` canônico público.
  return item.groupId === `explore:${targetId}:${actorKey}`;
}

export function getEligibleActions(
  save: CampaignSaveV1,
  targetId: string,
  characterId: string,
  participantId: string = DEFAULT_LOCAL_PARTICIPANT_ID,
  ignorePendingRollId?: string,
): ExplorationActionEligibility[] {
  const target = getExplorationTarget(targetId);
  if (!target || !isTargetAvailable(save, target, participantId)) return [];

  const hero = save.party.find((member) => member.id === characterId);
  if (!hero) return [];

  const summary = summarizeBuild(hero);
  const record = save.exploration?.targets[target.id];
  const actorKey = target.attemptPolicy === "once-per-party" ? "party" : hero.id;
  const alreadyTried = Boolean(record?.rolls[actorKey]);
  const targetResolved = Boolean(record?.resolved);
  const pendingRoute = Boolean(record?.route && !record.route.applied);
  const appliedRoute = Boolean(record?.route?.applied);
  const hasPendingForActorKey = (save.exploration?.pendingRolls ?? []).some(
    (item) =>
      item.id !== ignorePendingRollId &&
      matchesExplorationPendingSlot(item, target.id, actorKey),
  );

  return target.actions.map((action) => {
    const skillLine = findSkillLine(summary.skills, action.skillId);
    const skillName = skillLine?.name ?? getSkillName(action.skillId);
    const dc =
      record?.dcSnapshot[action.id] ??
      (action.check.kind === "dc" ? computeActionDc(action, save) : undefined);
    const revealDc =
      (action.check.kind === "dc" && Boolean(action.check.revealBefore)) ||
      Boolean(record && Object.keys(record.rolls).length > 0);

    if (!skillLine) {
      return {
        actionId: action.id,
        skillId: action.skillId,
        skillName,
        allowed: false,
        reason: "Perícia indisponível na ficha.",
        dc,
        revealDc,
      };
    }

    let reason: string | undefined;
    if (appliedRoute) {
      reason = "Desfecho já aplicado.";
    } else if (pendingRoute) {
      reason = "Confirme o resultado da abordagem anterior.";
    } else if (hasPendingForActorKey) {
      reason = "Já há uma rolagem pendente neste alvo.";
    } else if (targetResolved) {
      reason = "Alvo já investigado.";
    } else if (alreadyTried) {
      reason =
        target.attemptPolicy === "once-per-party"
          ? "O grupo já tentou esta abordagem."
          : `${hero.name} já tentou este alvo.`;
    } else if (action.trapTrigger?.trap.kind === "attack" && save.partyVitals?.[hero.id]) {
      const actor = combatantFromBuild(hero,{x:0,y:0});
      applyHeroVitalsToCombatant(actor,save.partyVitals[hero.id]);
      if (actor.hp <= 0 || !canAct(actor) || isHelpless(actor)) reason = "Herói incapaz de desarmar a armadilha.";
    }
    if (!reason && action.requiresTrained && skillLine.ranks < 1) {
      reason = "Requer graduação";
    } else if (!reason && action.requiresClue && !hasStoryOrExplorationEvent(save, action.requiresClue)) {
      reason = "Requer indício prévio.";
    }

    const insight = action.trapSearch && action.skillId === "search"
      ? Math.max(0,...(save.partyVitals?.[hero.id]?.activeEffects??[])
          .filter(e=>e.effectSpecId==="spell:find-traps" && e.sourceActorId===hero.id &&
            typeof e.casterLevel==="number" && Number.isInteger(e.casterLevel) && e.casterLevel>0 &&
            (e.remainingSeconds !== undefined ? (e.remainingSeconds??0)>0 : (e.remainingRounds??0)>0))
          .map(e=>trapSearchInsight(e.casterLevel!)??0))
      : 0;
    return {
      actionId: action.id,
      skillId: action.skillId,
      skillName,
      allowed: !reason,
      ...(reason ? { reason } : {}),
      skillTotal: skillLine.total + insight,
      ranks: skillLine.ranks,
      classSkill: skillLine.classSkill,
      skillParts: insight > 0 ? [...skillLine.parts,{label:"Encontrar Armadilhas (intuição)",value:insight}] : skillLine.parts,
      dc,
      revealDc,
    };
  });
}

export function openExplorationTarget(
  save: CampaignSaveV1,
  targetId: string,
  seed?: number,
  timestamp?: string,
  participantId: string = DEFAULT_LOCAL_PARTICIPANT_ID,
): CampaignSaveV1 {
  const target = getExplorationTarget(targetId);
  if (!target || !isTargetAvailable(save, target, participantId)) return save;

  const existing = save.exploration?.targets[target.id];
  if (existing) return save;

  const exploration = ensureExplorationState(save, seed);
  exploration.targets[target.id] = {
    targetId: target.id,
    chapterId: target.chapterId,
    stageId: target.stageId,
    version: EXPLORATION_VERSION,
    dcSnapshot: buildDcSnapshot(target, save),
    rolls: {},
    resolved: false,
    resolvedEventIds: [],
  };

  return bumpSave(save, { exploration }, timestamp);
}

function buildRouteFromEffect(effect: ExplorationEffect): ExplorationTargetRoute | undefined {
  if (effect.kind === "avoid-optional-encounter") {
    return {
      kind: "avoid",
      encounterId: effect.encounterId,
      eventId: effect.eventId,
      confirmLabel: effect.confirmLabel,
      applied: false,
    };
  }
  if (effect.kind === "proceed-optional-encounter") {
    return {
      kind: "encounter",
      encounterId: effect.encounterId,
      eventId: effect.eventId,
      confirmLabel: effect.confirmLabel,
      applied: false,
    };
  }
  return undefined;
}

export function hasPendingExplorationRoute(save: CampaignSaveV1): boolean {
  const location = getCurrentExplorationLocation(save);
  if (!location || !save.exploration?.targets) return false;
  return Object.values(save.exploration.targets).some(
    (record) =>
      record.chapterId === location.chapterId &&
      record.stageId === location.stageId &&
      Boolean(record.route && !record.route.applied),
  );
}

/**
 * Resolve o disparo de uma armadilha fora de combate usando o mesmo motor D&D 3.5 de resistências
 * (1/20 naturais, Evasão/Evasão Aprimorada, Sentir Armadilhas, Graça Divina e traços raciais)
 * e persiste o PV resultante em `partyVitals` para o próximo encontro.
 */
export function resolveExplorationTrap(
  save: CampaignSaveV1,
  trap: ExplorationTrapSpec,
  actorHero: CharacterBuild,
  rng: Rng,
  timestamp?: string,
): { resolution: ExplorationTrapResolution; partyVitals: Record<string, HeroVitals> } {
  const rolledAt = nowIso(timestamp);
  const targets = trap.targetScope === "party" ? save.party : [actorHero];
  let baseDamage = trap.kind === "attack" ? 0 : Math.max(1, rollDice(rng, trap.damageDice).total);
  const nextVitals: Record<string, HeroVitals> = save.partyVitals
    ? structuredClone(save.partyVitals)
    : {};
  const outcomes: ExplorationTrapHeroOutcome[] = [];

  for (const member of targets) {
    const combatant = combatantFromBuild(member, { x: 0, y: 0 });
    const existing = nextVitals[member.id];
    applyHeroVitalsToCombatant(combatant, existing);
    const hpBefore = Math.min(combatant.maxHp, Math.max(-9, combatant.hp));
    // A tentativa conhecida de desarmar não é um ataque surpresa. Não concede esquiva a indefesos/cegos.
    combatant.flatFooted = false;
    combatant.conditions = combatant.conditions.filter(c => c !== "flat-footed");
    let check: CheckOutcome;
    let attack: ExplorationTrapHeroOutcome["attack"];
    let damageDealt: number;
    let evasionApplied: "evasion" | "improved-evasion" | undefined;
    if (trap.kind === "attack") {
      const trapSenseBonus = isHelpless(combatant) || hasCondition(combatant,"stunned") || hasCondition(combatant,"blinded") || hasCondition(combatant,"rebuked") ? 0 : combatant.trapSenseBonus ?? 0;
      const ac = publicAc(combatant, undefined, trap.attackRange) + trapSenseBonus;
      const roll = rollD20(rng), total = roll + trap.attackBonus;
      const hits = (natural:number) => natural !== 1 && (natural === 20 || natural + trap.attackBonus >= ac);
      const hit = hits(roll);
      let critical = false, confirmation: number | undefined, fortificationRoll: number | undefined;
      if (hit && roll >= trap.critRange && !isImmuneToCriticalHits(combatant).immune) {
        confirmation = rollD20(rng);
        if (hits(confirmation)) {
          if ((combatant.fortificationPercent ?? 0) > 0) fortificationRoll = rollDie(rng, 100);
          critical = fortificationRoll === undefined || fortificationRoll > (combatant.fortificationPercent ?? 0);
        }
      }
      if (hit) {
        const multiplier = critical ? trap.critMultiplier : 1;
        baseDamage = Array.from({length:multiplier},()=>Math.max(1,rollDice(rng,trap.damageDice).total)).reduce((a,b)=>a+b,0);
      }
      const rd = resolveHighestApplicableDr(combatant,{damageType:trap.damageType})?.amount ?? 0;
      damageDealt = Math.max(0,baseDamage-rd);
      attack = { hit, armorClass:ac, trapSenseBonus, critical, ...(confirmation === undefined ? {} : {confirmation:{sides:20,value:confirmation}}), ...(fortificationRoll === undefined ? {} : {fortificationRoll}) };
      check = {kind:"special", subkind:"trap-attack",actorId:trap.id,targetId:member.id,sourceLabel:trap.name,
        dice:[{sides:20,value:roll}],bonus:trap.attackBonus,total,dc:ac,status:hit?"success":"fail",rulesVersion:"checks-v3",
        ...(roll===1 || roll===20 ? {natural:roll} : {})};
    } else {
      const saveRes = resolveSavingThrow(
        rng,
        combatant,
        trap.save,
        trap.dc,
        {
          source: "trap",
          sourceLabel: trap.name,
          halfOnSave: trap.halfOnSave,
          evasionEligible: trap.evasionEligible ?? true,
        },
        {
          actorId: member.id,
          naturalAuto: true,
          dynamic: true,
          rulesVersion: "checks-v3",
        },
      );

      check = saveRes.outcome;
      if (trap.save === "ref" && trap.halfOnSave) {
        const ev = applyReflexDamageWithEvasion(
          baseDamage,
          saveRes.passed,
          combatant,
          trap.evasionEligible ?? true,
        );
        damageDealt = ev.damage;
        evasionApplied = ev.evasionApplied;
      } else {
        damageDealt = saveRes.passed
          ? trap.halfOnSave
            ? Math.floor(baseDamage / 2)
            : 0
          : baseDamage;
      }
    }
    // Dano residual à reserva temporária é aplicado antes dos PV reais.
    if (damageDealt > 0) damageDealt -= absorbTemporaryHp(combatant, damageDealt);
    let hpAfter = Math.max(-9, hpBefore - damageDealt);
    // Evita soft-lock fora de combate se o último herói consciente cair a <= 0 PV.
    const otherConscious = save.party.some((other) => {
      if (other.id === member.id) return false;
      const otherHp = nextVitals[other.id]?.currentHp ?? summarizeBuild(other).hp;
      return otherHp > 0;
    });
    if (!otherConscious && hpBefore > 0 && hpAfter <= 0) {
      hpAfter = 1;
      damageDealt = Math.max(0, hpBefore - hpAfter);
    }

    const conditions: Condition[] = (existing?.conditions ?? []).filter(
      (c) => c !== "disabled" && c !== "stable" && c !== "dying" && c !== "unconscious",
    );
    if (hpAfter === 0) {
      conditions.push("disabled");
    } else if (hpAfter < 0) {
      conditions.push("stable", "unconscious");
    } else if (conditions.includes("sleeping") || (combatant.nonlethalDamage ?? 0) > hpAfter) {
      conditions.push("unconscious");
    }
    damageDealt = Math.max(0,hpBefore-hpAfter);

    nextVitals[member.id] = {
      ...existing,
      tempHp:combatant.tempHp,
      tempHpSources:combatant.tempHpSources,
      currentHp: hpAfter,
      maxHpSnapshot: computeUnbuffedBaseMaxHp(member),
      conditions,
      updatedAt: rolledAt,
    };

    outcomes.push({
      characterId: member.id,
      characterName: member.name,
      check: {
        ...check,
        appliedSummary:
          evasionApplied === "evasion"
            ? "Evasão (0 de dano)"
            : evasionApplied === "improved-evasion"
              ? `Evasão Aprimorada (−${damageDealt} PV)`
              : damageDealt > 0
                ? `−${damageDealt} PV`
                : "Sem dano",
      },
      damageDealt,
      hpBefore,
      hpAfter,
      ...(evasionApplied ? { evasionApplied } : {}),
      ...(attack ? {attack} : {}),
    });
  }

  return {
    resolution: {
      trapId: trap.id,
      trapName: trap.name,
      damageDice: trap.damageDice,
      baseDamage,
      outcomes,
    },
    partyVitals: nextVitals,
  };
}

export function resolveExplorationCheck(
  save: CampaignSaveV1,
  command: {
    targetId: string;
    actionId: string;
    characterId: string;
    participantId?: string;
    seed?: number;
    /** Uso interno de sinais multiobservadores: permite rolagem independente de outro observador já confirmado sem duplicar efeito compartilhado. */
    allowIndependentSignalRoll?: boolean;
    /** Quando verdadeiro, armadilhas de resistência criam pedidos interativos pendentes (10s + fallback) em vez de rolar o save silenciosamente. */
    interactiveTraps?: boolean;
    nowMs?: number;
    /** Uso interno na resolução de pedido pendente: ignora o próprio pedido na checagem de exclusividade e preserva snapshot congelado. */
    resolvingPendingRollId?: string;
    frozenBonus?: number;
    frozenDc?: number;
    frozenSeed?: number;
  },
  timestamp?: string,
): CampaignSaveV1 {
  const participantId = command.participantId ?? DEFAULT_LOCAL_PARTICIPANT_ID;
  const target = getExplorationTarget(command.targetId);
  if (!target || !isTargetAvailable(save, target, participantId)) return save;

  const action = target.actions.find((item) => item.id === command.actionId);
  if (!action) return save;

  const hero = save.party.find((member) => member.id === command.characterId);
  if (!hero) return save;

  const eligibility = getEligibleActions(
    save,
    target.id,
    hero.id,
    participantId,
    command.resolvingPendingRollId,
  ).find((entry) => entry.actionId === action.id);
  const canProceedOnResolvedSignal =
    Boolean(command.allowIndependentSignalRoll) &&
    eligibility?.reason === "Alvo já investigado." &&
    eligibility.skillTotal !== undefined &&
    !(action.requiresTrained && (eligibility.ranks ?? 0) < 1);
  if (
    (!eligibility?.allowed && !canProceedOnResolvedSignal) ||
    eligibility?.skillTotal === undefined
  ) {
    return save;
  }

  const exploration = ensureExplorationState(save, command.seed);
  const existingRecord = exploration.targets[target.id];
  const actorKey = target.attemptPolicy === "once-per-party" ? "party" : hero.id;
  if (
    existingRecord?.rolls[actorKey] ||
    (!command.allowIndependentSignalRoll && existingRecord?.resolved) ||
    existingRecord?.route
  ) {
    return save;
  }

  const dcSnapshot = existingRecord
    ? { ...buildDcSnapshot(target, save), ...existingRecord.dcSnapshot }
    : buildDcSnapshot(target, save);

  // A seed NÃO inclui actionId, timestamp ou contagem de reload (§7.2); preserva snapshot quando vindo de pedido pendente.
  const rollSeed =
    command.frozenSeed ??
    hashExplorationSeed(
      exploration.campaignSeed,
      target.chapterId,
      target.stageId,
      target.id,
      String(target.version),
      actorKey,
    );
  const rng = createRng(rollSeed);
  const bonus = command.frozenBonus ?? eligibility.skillTotal;

  let d20: number;
  let total: number;
  let dc: number;
  let success: boolean;
  let opponentRoll: number | undefined;
  let opponentBonus: number | undefined;
  let opposedWinner: "actor" | "target" | undefined;
  let opposedRerolls: number | undefined;
  if (action.check.kind === "opposed") {
    // Reutiliza o resolvedor oposto D&D 3.5 (maior modificador vence empate; se iguais, desempate determinístico).
    const opposed = resolveOpposedCheck(rng, "grapple", bonus, action.check.opponentBonus);
    d20 = opposed.actorRoll;
    total = opposed.actorTotal;
    opponentRoll = opposed.targetRoll;
    opponentBonus = opposed.targetBonus;
    dc = opposed.targetTotal!;
    success = opposed.winner === "actor";
    opposedWinner = opposed.winner;
    opposedRerolls = opposed.rerolls;
  } else {
    d20 = rollD20(rng);
    total = d20 + bonus;
    dc = command.frozenDc ?? dcSnapshot[action.id] ?? computeActionDc(action, save);
    dcSnapshot[action.id] = dc;
    success = total >= dc;
  }

  const rolledAt = nowIso(timestamp);
  const effect = success ? action.onSuccess : action.onFailure;

  let trapResolution: ExplorationTrapResolution | undefined;
  let nextPartyVitals: Record<string, HeroVitals> | undefined;
  const newPendingTrapRolls: PendingRollRequest[] = [];
  if (!success && action.trapTrigger) {
    const margin = dc - total;
    const triggered =
      Boolean(action.trapTrigger.alwaysOnFailure) ||
      (action.trapTrigger.onFailureMargin !== undefined &&
        margin >= action.trapTrigger.onFailureMargin);
    if (triggered) {
      const trap = action.trapTrigger.trap;
      if (command.interactiveTraps && trap.kind !== "attack") {
        const nowMs = command.nowMs ?? (Date.parse(rolledAt) || Date.now());
        const targets = trap.targetScope === "party" ? save.party : [hero];
        const groupKey = `trap:${target.id}:${actorKey}:${trap.id}`;
        const existingVitals = save.partyVitals ?? {};
        for (const member of targets) {
          const combatant = combatantFromBuild(member, { x: 0, y: 0 });
          applyHeroVitalsToCombatant(combatant, existingVitals[member.id]);
          combatant.flatFooted = false;
          combatant.conditions = combatant.conditions.filter((c) => c !== "flat-footed");
          const saveCtx = {
            source: "trap" as const,
            sourceLabel: trap.name,
            halfOnSave: trap.halfOnSave,
            evasionEligible: trap.evasionEligible ?? true,
          };
          const imm = immunityReasonForSave(combatant, saveCtx);
          if (imm) continue;
          const bd = effectiveSaveBreakdown(combatant, trap.save, saveCtx);
          const saveLabel = SAVE_LABEL[trap.save];
          newPendingTrapRolls.push({
            id: `roll:trap:${target.id}:${actorKey}:${trap.id}:${member.id}`,
            groupId: groupKey,
            version: 1,
            schemaVersion: INTERACTIVE_ROLL_SCHEMA_VERSION,
            kind: "save",
            subkind: "trap-save",
            actorId: member.id,
            actorName: member.name,
            ...(member.tokenId ? { actorTokenId: member.tokenId } : {}),
            ...(member.portrait ? { actorPortrait: structuredClone(member.portrait) } : {}),
            ...(member.ownerId ? { authorizedOwnerUserId: member.ownerId } : {}),
            authorizedController: "player",
            dieSides: 20,
            dieCount: 1,
            bonus: bd.total,
            modifiers: bd.modifiers,
            dc: trap.dc,
            dcVisibility: "public",
            saveType: trap.save,
            sourceRef: trap.id,
            title: `${saveLabel} — Esquivar da armadilha!`,
            narrative: `${trap.name} disparou! ${member.name}, role ${saveLabel} (CD ${trap.dc})!`,
            tooltip: `Armadilha D&D 3.5: teste de ${saveLabel} (1d20 + bônus, inclui Sentir Armadilhas e Evasão quando aplicável).`,
            createdAtMs: nowMs,
            availableAtMs: nowMs,
            deadlineAtMs: nowMs + DEFAULT_INTERACTIVE_ROLL_TIMEOUT_MS,
            timeoutMs: DEFAULT_INTERACTIVE_ROLL_TIMEOUT_MS,
            visibility: "public",
            blocksTurnProgression: true,
            status: "pending",
            continuation: {
              kind: "exploration-trap-save",
              targetId: target.id,
              actorKey,
              trapId: trap.id,
              trapName: trap.name,
              characterId: member.id,
              saveType: trap.save,
              dc: trap.dc,
              halfOnSave: trap.halfOnSave,
              evasionEligible: trap.evasionEligible ?? true,
              damageDice: trap.damageDice,
              groupKey,
              seed: rollSeed,
            },
          });
        }
      } else {
        const trapRes = resolveExplorationTrap(
          save,
          trap,
          hero,
          rng,
          rolledAt,
        );
        trapResolution = trapRes.resolution;
        nextPartyVitals = trapRes.partyVitals;
      }
    }
  }

  const roll: ExplorationRoll = {
    targetId: target.id,
    targetVersion: EXPLORATION_VERSION,
    actionId: action.id,
    skillId: action.skillId,
    characterId: hero.id,
    characterName: hero.name,
    seed: rollSeed,
    d20,
    bonus,
    total,
    dc,
    success,
    rolledAt,
    difficulty: effectiveDifficulty(save),
    ...(action.check.adaptationNote ? { adaptationNote: action.check.adaptationNote } : {}),
    ...(opponentRoll !== undefined ? { opponentRoll } : {}),
    ...(opponentBonus !== undefined ? { opponentBonus } : {}),
    ...(opposedWinner ? { opposedWinner } : {}),
    ...(opposedRerolls ? { opposedRerolls } : {}),
    ...(trapResolution ? { trapResolution } : {}),
  };

  const eventId = effectEventId(effect);
  const route = buildRouteFromEffect(effect);
  const resolvedEventIds = existingRecord ? [...existingRecord.resolvedEventIds] : [];
  if (eventId && !resolvedEventIds.includes(eventId)) {
    resolvedEventIds.push(eventId);
  }
  const resolved =
    Boolean(existingRecord?.resolved) ||
    target.attemptPolicy === "once-per-party" ||
    (success && effect.kind !== "none");

  exploration.targets[target.id] = {
    targetId: target.id,
    chapterId: target.chapterId,
    stageId: target.stageId,
    version: EXPLORATION_VERSION,
    dcSnapshot,
    rolls: {
      ...(existingRecord?.rolls ?? {}),
      [actorKey]: roll,
    },
    resolved,
    resolvedEventIds,
    ...(route ? { route } : {}),
  };

  let journeys = save.journeys;
  if (
    eventId &&
    !route &&
    save.phase === "chapter_scene" &&
    save.journeys?.[target.chapterId]
  ) {
    const progress = save.journeys[target.chapterId]!;
    if (!progress.events.includes(eventId)) {
      journeys = {
        ...save.journeys,
        [target.chapterId]: {
          ...progress,
          events: [...progress.events, eventId],
        },
      };
    }
  }

  if (newPendingTrapRolls.length > 0) {
    exploration.pendingTrapRolls = [
      ...(exploration.pendingTrapRolls ?? []),
      ...newPendingTrapRolls,
    ];
  }

  return bumpSave(
    save,
    {
      exploration,
      ...(journeys ? { journeys } : {}),
      ...(nextPartyVitals ? { partyVitals: nextPartyVitals } : {}),
    },
    rolledAt,
  );
}

/**
 * Solicita (SEM pré-rolar RNG!) um pedido pendente interativo de perícia ativa ou teste oposto
 * de exploração (Solo ou Coop). O d20 canônico é consumido SOMENTE em `resolveExplorationPendingRoll`
 * (clique manual ou fallback explícito de 10s).
 */
export function requestExplorationCheck(
  save: CampaignSaveV1,
  command: {
    targetId: string;
    actionId: string;
    characterId: string;
    participantId?: string;
    seed?: number;
    interactiveTraps?: boolean;
    nowMs?: number;
  },
  timestamp?: string,
): CampaignSaveV1 {
  const rolledAt = nowIso(timestamp);
  const nowMs = command.nowMs ?? (Date.parse(rolledAt) || Date.now());
  const baseSave = reconcileExplorationPendingRolls(save, nowMs, rolledAt);

  const participantId = command.participantId ?? DEFAULT_LOCAL_PARTICIPANT_ID;
  const target = getExplorationTarget(command.targetId);
  if (!target || !isTargetAvailable(baseSave, target, participantId)) return baseSave;

  const action = target.actions.find((item) => item.id === command.actionId);
  if (!action) return baseSave;

  const hero = baseSave.party.find((member) => member.id === command.characterId);
  if (!hero) return baseSave;

  const exploration = ensureExplorationState(baseSave, command.seed);
  const existingRecord = exploration.targets[target.id];
  const actorKey = target.attemptPolicy === "once-per-party" ? "party" : hero.id;
  if (existingRecord?.rolls[actorKey] || existingRecord?.resolved || existingRecord?.route) {
    return baseSave;
  }

  // Exclusividade estrita por (targetId, actorKey) ANTES de enqueue:
  // impede substituir pedido aberto, sobrepor outra opção concorrente ou renovar o prazo em `once-per-hero` e `once-per-party`!
  const existingForSlot = (exploration.pendingRolls ?? []).find(
    (item) =>
      item.status === "pending" &&
      item.continuation.kind === "exploration-skill-check" &&
      item.continuation.targetId === target.id &&
      item.continuation.actorKey === actorKey,
  );
  if (existingForSlot) {
    return baseSave;
  }

  const eligibility = getEligibleActions(baseSave, target.id, hero.id, participantId).find(
    (entry) => entry.actionId === action.id,
  );
  if (!eligibility?.allowed || eligibility.skillTotal === undefined) {
    return baseSave;
  }

  const rollId = `roll:explore:${target.id}:${actorKey}:${action.id}`;
  const dcSnapshot = existingRecord
    ? { ...buildDcSnapshot(target, baseSave), ...existingRecord.dcSnapshot }
    : buildDcSnapshot(target, baseSave);
  const dc =
    action.check.kind === "dc"
      ? (dcSnapshot[action.id] ?? computeActionDc(action, baseSave))
      : undefined;
  const revealDc = action.check.kind === "dc" && Boolean(action.check.revealBefore);
  const rollSeed = hashExplorationSeed(
    exploration.campaignSeed,
    target.chapterId,
    target.stageId,
    target.id,
    String(target.version),
    actorKey,
  );
  const skillName = getSkillName(action.skillId);
  const isOpposed = action.check.kind === "opposed";
  const pendingReq: PendingRollRequest = {
    id: rollId,
    groupId: `explore:${target.id}:${actorKey}`,
    version: 1,
    schemaVersion: INTERACTIVE_ROLL_SCHEMA_VERSION,
    kind: isOpposed ? "opposed" : "skill",
    subkind: action.skillId,
    actorId: hero.id,
    actorName: hero.name,
    ...(hero.tokenId ? { actorTokenId: hero.tokenId } : {}),
    ...(hero.portrait ? { actorPortrait: structuredClone(hero.portrait) } : {}),
    ...(hero.ownerId ? { authorizedOwnerUserId: hero.ownerId } : {}),
    authorizedController: "player",
    dieSides: 20,
    dieCount: 1,
    bonus: eligibility.skillTotal,
    modifiers: eligibility.skillParts
      ? eligibility.skillParts.map((p) => ({ ...p }))
      : [{ label: skillName, value: eligibility.skillTotal }],
    ...(dc !== undefined ? { dc } : {}),
    dcVisibility: revealDc ? "public" : "hidden",
    sourceRef: `${target.id}:${action.id}`,
    title: isOpposed
      ? `${skillName} (Teste Oposto) — ${action.label}`
      : `${skillName} — ${action.label}`,
    narrative: `${hero.name} tenta "${action.label}" em ${target.label} (${skillName} ${eligibility.skillTotal >= 0 ? `+${eligibility.skillTotal}` : eligibility.skillTotal}). Role 1d20!`,
    tooltip: isOpposed
      ? `Teste oposto de ${skillName} (SRD 3.5): 1 e 20 naturais não são sucesso/falha automáticos; empate favorece maior modificador.`
      : `Teste de perícia ${skillName} (SRD 3.5): 1d20 + bônus contra a CD do desafio.`,
    createdAtMs: nowMs,
    availableAtMs: nowMs,
    deadlineAtMs: nowMs + DEFAULT_INTERACTIVE_ROLL_TIMEOUT_MS,
    timeoutMs: DEFAULT_INTERACTIVE_ROLL_TIMEOUT_MS,
    visibility: "public",
    blocksTurnProgression: false,
    status: "pending",
    continuation: {
      kind: "exploration-skill-check",
      targetId: target.id,
      actionId: action.id,
      characterId: hero.id,
      actorKey,
      skillId: action.skillId,
      checkKind: action.check.kind,
      bonus: eligibility.skillTotal,
      ...(dc !== undefined ? { dc } : {}),
      ...(action.check.kind === "opposed"
        ? {
            opponentBonus: action.check.opponentBonus,
            opponentLabel: action.check.opponentLabel,
          }
        : {}),
      interactiveTraps: command.interactiveTraps ?? true,
      seed: rollSeed,
    },
  };

  exploration.pendingRolls = [...(exploration.pendingRolls ?? []), pendingReq];
  return bumpSave(baseSave, { exploration }, rolledAt);
}

/**
 * Resolve de forma idempotente (clique manual ou fallback explícito de 10s) um pedido pendente
 * de perícia ativa ou teste oposto de exploração, executando RNG canônico SOMENTE agora e
 * encadeando para `pendingTrapRolls` caso alguma armadilha seja disparada.
 */
export function resolveExplorationPendingRoll(
  save: CampaignSaveV1,
  command: {
    rollRequestId: string;
    characterId?: string;
    requesterUserId?: string;
    source?: "manual" | "timeout";
    expectedRollVersion?: number;
    nowMs?: number;
  },
  timestamp?: string,
): CampaignSaveV1 {
  const pendingList = save.exploration?.pendingRolls ?? [];
  const req = pendingList.find((item) => item.id === command.rollRequestId);
  if (!req || req.status !== "pending" || req.continuation.kind !== "exploration-skill-check") {
    return save;
  }
  const cont = req.continuation;
  if (command.characterId && command.characterId !== cont.characterId) {
    return save;
  }
  if (
    command.expectedRollVersion !== undefined &&
    req.version !== command.expectedRollVersion
  ) {
    throw new Error("Pedido de rolagem de exploração desatualizado.");
  }
  const member = save.party.find((h) => h.id === cont.characterId);
  if (!member) return save;
  if (
    command.source !== "timeout" &&
    command.requesterUserId &&
    member.ownerId &&
    member.ownerId !== command.requesterUserId
  ) {
    throw new Error("Apenas o dono do herói pode rolar este teste de exploração.");
  }

  const rolledAt = nowIso(timestamp);
  const nowMs = command.nowMs ?? (Date.parse(rolledAt) || Date.now());
  const source = command.source ?? "manual";
  if (source !== "timeout" && nowMs < req.availableAtMs) {
    throw new Error("A janela de rolagem ainda não está disponível.");
  }
  const effectiveSource: "manual" | "timeout" =
    req.deadlineAtMs !== null && nowMs >= req.deadlineAtMs ? "timeout" : source;

  const afterCheck = resolveExplorationCheck(
    save,
    {
      targetId: cont.targetId,
      actionId: cont.actionId,
      characterId: cont.characterId,
      interactiveTraps: cont.interactiveTraps,
      nowMs,
      resolvingPendingRollId: req.id,
      frozenBonus: cont.bonus ?? req.bonus,
      ...(cont.dc !== undefined ? { frozenDc: cont.dc } : {}),
      frozenSeed: cont.seed,
    },
    rolledAt,
  );

  // Se o pedido se tornou inválido (ex.: alvo mudou de estágio ou já havia sido resolvido), cancela explicitamente em vez de travar
  const hadRollBefore = Boolean(save.exploration?.targets[cont.targetId]?.rolls[cont.actorKey]);
  const roll = afterCheck.exploration?.targets[cont.targetId]?.rolls[cont.actorKey];
  if (!roll || hadRollBefore) {
    const cancelledExp = ensureExplorationState(save);
    const cancelledReq: PendingRollRequest = {
      ...req,
      status: "cancelled",
      cancelReason: hadRollBefore ? "already-resolved" : "invalidated",
      resolvedAtMs: nowMs,
      version: req.version + 1,
    };
    cancelledExp.pendingRolls = (cancelledExp.pendingRolls ?? []).filter((r) => r.id !== req.id);
    cancelledExp.resolvedRolls = [...(cancelledExp.resolvedRolls ?? []), cancelledReq].slice(-24);
    return bumpSave(save, { exploration: cancelledExp }, rolledAt);
  }

  const exploration = ensureExplorationState(afterCheck);
  const fallbackLabelPt =
    effectiveSource === "timeout" ? formatFallbackNoticePt(req.timeoutMs) : undefined;
  const skillName = getSkillName(cont.skillId as ExplorationSkill);

  const resolvedReq: PendingRollRequest = {
    ...req,
    status: effectiveSource === "timeout" ? "expired" : "resolved",
    resolutionSource: effectiveSource,
    resolvedAtMs: nowMs,
    ...(effectiveSource !== "timeout" && command.requesterUserId
      ? { resolvedByUserId: command.requesterUserId }
      : {}),
    version: req.version + 1,
    result: {
      naturalRolls: [roll.d20],
      natural: roll.d20,
      bonus: roll.bonus,
      total: roll.total,
      ...(cont.checkKind === "dc" ? { dc: roll.dc } : {}),
      passed: roll.success,
      ...(roll.opponentRoll !== undefined ? { opponentRoll: roll.opponentRoll } : {}),
      ...(roll.opponentBonus !== undefined ? { opponentBonus: roll.opponentBonus } : {}),
      ...(cont.checkKind === "opposed" ? { opponentTotal: roll.dc } : {}),
      ...(roll.opposedRerolls ? { rerolls: roll.opposedRerolls } : {}),
      summaryPt: `${member.name}: ${skillName} d20 ${roll.d20} ${roll.bonus >= 0 ? `+ ${roll.bonus}` : `− ${Math.abs(roll.bonus)}`} = ${roll.total}${cont.checkKind === "opposed" ? ` (${roll.success ? "venceu o teste oposto" : "falhou no teste oposto"})` : ` vs CD ${roll.dc} (${roll.success ? "sucesso" : "falha"})`}${fallbackLabelPt ? ` [${fallbackLabelPt}]` : ""}`,
      ...(fallbackLabelPt ? { fallbackLabelPt } : {}),
    },
  };

  exploration.pendingRolls = (exploration.pendingRolls ?? []).filter((r) => r.id !== req.id);
  exploration.resolvedRolls = [...(exploration.resolvedRolls ?? []), resolvedReq].slice(-24);

  // Reconcilia eventuais pedidos irmãos que ficaram inválidos (ex.: alvo foi resolvido pela descoberta de A),
  // preservando TODOS os demais pedidos válidos (outro herói/outro alvo), armadilhas pendentes e histórico!
  return reconcileExplorationPendingRolls(
    bumpSave(afterCheck, { exploration }, rolledAt),
    nowMs,
    rolledAt,
  );
}

/**
 * Resolve de forma idempotente (clique manual ou fallback de 10s) um pedido pendente de resistência
 * contra armadilha de exploração, consumindo RNG canônico SOMENTE no momento da resolução.
 */
export function resolveExplorationTrapRoll(
  save: CampaignSaveV1,
  command: {
    rollRequestId: string;
    characterId?: string;
    source?: "manual" | "timeout";
    nowMs?: number;
  },
  timestamp?: string,
): CampaignSaveV1 {
  const pendingList = save.exploration?.pendingTrapRolls ?? [];
  const req = pendingList.find((item) => item.id === command.rollRequestId);
  if (!req || req.status !== "pending" || req.continuation.kind !== "exploration-trap-save") {
    return save;
  }
  const cont = req.continuation;
  if (command.characterId && command.characterId !== cont.characterId) {
    return save;
  }
  const member = save.party.find((h) => h.id === cont.characterId);
  if (!member) return save;

  const rolledAt = nowIso(timestamp);
  const nowMs = command.nowMs ?? (Date.parse(rolledAt) || Date.now());
  const source = command.source ?? "manual";
  if (source !== "timeout" && nowMs < req.availableAtMs) {
    throw new Error("A janela de rolagem ainda não está disponível.");
  }
  const effectiveSource: "manual" | "timeout" =
    req.deadlineAtMs !== null && nowMs >= req.deadlineAtMs ? "timeout" : source;
  const exploration = structuredClone(save.exploration!);
  const record = exploration.targets[cont.targetId];
  const roll = record?.rolls[cont.actorKey];

  // Dano base da armadilha é rolado uma única vez no primeiro save resolvido do grupo (nunca antes do clique/timeout)
  let baseDamage = roll?.trapResolution?.baseDamage;
  if (baseDamage === undefined) {
    const dmgRng = createRng(hashExplorationSeed(cont.seed, "trap-base-damage", cont.groupKey));
    baseDamage = Math.max(1, rollDice(dmgRng, cont.damageDice).total);
  }

  const nextVitals: Record<string, HeroVitals> = save.partyVitals
    ? structuredClone(save.partyVitals)
    : {};
  const combatant = combatantFromBuild(member, { x: 0, y: 0 });
  const existing = nextVitals[member.id];
  applyHeroVitalsToCombatant(combatant, existing);
  const hpBefore = Math.min(combatant.maxHp, Math.max(-9, combatant.hp));
  combatant.flatFooted = false;
  combatant.conditions = combatant.conditions.filter((c) => c !== "flat-footed");

  const saveRng = createRng(hashExplorationSeed(cont.seed, "trap-save", req.id));
  const saveRes = resolveSavingThrow(
    saveRng,
    combatant,
    cont.saveType,
    cont.dc,
    {
      source: "trap",
      sourceLabel: cont.trapName,
      halfOnSave: cont.halfOnSave,
      evasionEligible: cont.evasionEligible,
    },
    {
      actorId: member.id,
      naturalAuto: true,
      dynamic: true,
      rulesVersion: "checks-v3",
    },
  );

  let damageDealt: number;
  let evasionApplied: "evasion" | "improved-evasion" | undefined;
  if (cont.saveType === "ref" && cont.halfOnSave) {
    const ev = applyReflexDamageWithEvasion(baseDamage, saveRes.passed, combatant, cont.evasionEligible);
    damageDealt = ev.damage;
    evasionApplied = ev.evasionApplied;
  } else {
    damageDealt = saveRes.passed
      ? cont.halfOnSave
        ? Math.floor(baseDamage / 2)
        : 0
      : baseDamage;
  }

  if (damageDealt > 0) damageDealt -= absorbTemporaryHp(combatant, damageDealt);
  let hpAfter = Math.max(-9, hpBefore - damageDealt);
  const otherConscious = save.party.some((other) => {
    if (other.id === member.id) return false;
    const otherHp = nextVitals[other.id]?.currentHp ?? summarizeBuild(other).hp;
    return otherHp > 0;
  });
  if (!otherConscious && hpBefore > 0 && hpAfter <= 0) {
    hpAfter = 1;
    damageDealt = Math.max(0, hpBefore - hpAfter);
  }

  const conditions: Condition[] = (existing?.conditions ?? []).filter(
    (c) => c !== "disabled" && c !== "stable" && c !== "dying" && c !== "unconscious",
  );
  if (hpAfter === 0) conditions.push("disabled");
  else if (hpAfter < 0) conditions.push("stable", "unconscious");
  else if (conditions.includes("sleeping") || (combatant.nonlethalDamage ?? 0) > hpAfter) {
    conditions.push("unconscious");
  }
  damageDealt = Math.max(0, hpBefore - hpAfter);

  nextVitals[member.id] = {
    ...existing,
    tempHp: combatant.tempHp,
    tempHpSources: combatant.tempHpSources,
    currentHp: hpAfter,
    maxHpSnapshot: combatant.maxHp,
    conditions,
    updatedAt: rolledAt,
  };

  const fallbackLabelPt =
    effectiveSource === "timeout" ? formatFallbackNoticePt(req.timeoutMs) : undefined;
  const outcomeSummary =
    evasionApplied === "evasion"
      ? "Evasão (0 de dano)"
      : evasionApplied === "improved-evasion"
        ? `Evasão Aprimorada (−${damageDealt} PV)`
        : damageDealt > 0
          ? `−${damageDealt} PV`
          : "Sem dano";

  const heroOutcome: ExplorationTrapHeroOutcome = {
    characterId: member.id,
    characterName: member.name,
    check: {
      ...saveRes.outcome,
      appliedSummary: fallbackLabelPt ? `${outcomeSummary} (${fallbackLabelPt})` : outcomeSummary,
    },
    damageDealt,
    hpBefore,
    hpAfter,
    ...(evasionApplied ? { evasionApplied } : {}),
  };

  if (roll) {
    const existingOutcomes = roll.trapResolution?.outcomes ?? [];
    roll.trapResolution = {
      trapId: cont.trapId,
      trapName: cont.trapName,
      damageDice: cont.damageDice,
      baseDamage,
      outcomes: [...existingOutcomes, heroOutcome],
    };
  }

  const resolvedReq: PendingRollRequest = {
    ...req,
    status: effectiveSource === "timeout" ? "expired" : "resolved",
    resolutionSource: effectiveSource,
    resolvedAtMs: nowMs,
    version: req.version + 1,
    result: {
      naturalRolls: [saveRes.roll ?? 0],
      natural: saveRes.roll ?? 0,
      bonus: saveRes.bonus,
      total: saveRes.total,
      dc: cont.dc,
      passed: saveRes.passed,
      ...(saveRes.natural === 20 ? { natural20: true } : saveRes.natural === 1 ? { natural1: true } : {}),
      summaryPt: `${member.name}: ${SAVE_LABEL[cont.saveType]} d20 ${saveRes.roll ?? 0} ${saveRes.bonus >= 0 ? `+ ${saveRes.bonus}` : `− ${Math.abs(saveRes.bonus)}`} = ${saveRes.total} vs CD ${cont.dc} (${outcomeSummary})`,
      ...(fallbackLabelPt ? { fallbackLabelPt } : {}),
    },
  };

  exploration.pendingTrapRolls = (exploration.pendingTrapRolls ?? []).filter((r) => r.id !== req.id);
  exploration.resolvedTrapRolls = [...(exploration.resolvedTrapRolls ?? []), resolvedReq].slice(-24);

  return bumpSave(save, { exploration, partyVitals: nextVitals }, rolledAt);
}

export function expireExplorationPendingRolls(
  save: CampaignSaveV1,
  nowMs: number,
  timestamp?: string,
): { save: CampaignSaveV1; changed: boolean; resolvedIds: string[] } {
  let cur = save;
  const resolvedIds: string[] = [];

  const dueSkill = (cur.exploration?.pendingRolls ?? []).filter(
    (req) => req.status === "pending" && req.deadlineAtMs !== null && nowMs >= req.deadlineAtMs,
  );
  for (const req of dueSkill) {
    const next = resolveExplorationPendingRoll(
      cur,
      { rollRequestId: req.id, source: "timeout", nowMs },
      timestamp,
    );
    if (next !== cur) {
      cur = next;
      resolvedIds.push(req.id);
    }
  }

  const trapExp = expireExplorationTrapRolls(cur, nowMs, timestamp);
  if (trapExp.changed) {
    cur = trapExp.save;
    resolvedIds.push(...trapExp.resolvedIds);
  }

  return { save: cur, changed: resolvedIds.length > 0, resolvedIds };
}

export function expireExplorationTrapRolls(
  save: CampaignSaveV1,
  nowMs: number,
  timestamp?: string,
): { save: CampaignSaveV1; changed: boolean; resolvedIds: string[] } {
  const pending = save.exploration?.pendingTrapRolls ?? [];
  const expired = pending.filter(
    (req) => req.status === "pending" && req.deadlineAtMs !== null && nowMs >= req.deadlineAtMs,
  );
  if (expired.length === 0) return { save, changed: false, resolvedIds: [] };
  let cur = save;
  const resolvedIds: string[] = [];
  for (const req of expired) {
    const next = resolveExplorationTrapRoll(
      cur,
      { rollRequestId: req.id, source: "timeout", nowMs },
      timestamp,
    );
    if (next !== cur) {
      cur = next;
      resolvedIds.push(req.id);
    }
  }
  return { save: cur, changed: resolvedIds.length > 0, resolvedIds };
}

/**
 * Aplica de forma idempotente o desfecho pendente de uma abordagem social em encontro opcional.
 * Nunca aceita nextStageId ou chapterId arbitrário da UI e nunca permite pular combates principais.
 */
export function applyExplorationOutcome(
  save: CampaignSaveV1,
  command: { targetId: string },
  timestamp?: string,
): CampaignSaveV1 {
  if (hasPendingExplorationTrapRolls(save)) return save;
  const target = getExplorationTarget(command.targetId);
  const existingRecord = save.exploration?.targets[command.targetId];
  if (!target || !existingRecord?.route || existingRecord.route.applied) return save;

  const route = existingRecord.route;
  const location = getCurrentExplorationLocation(save);
  if (!location || location.chapterId !== target.chapterId || location.stageId !== target.stageId) {
    return save;
  }

  if (save.phase !== "chapter_scene" || save.activeCombat || save.checkpoint) return save;
  const progress = journeyProgress(save);
  const stage = journeyStage(save);
  const chapter = getCampaignChapter(save.activeChapterId);
  if (
    !progress ||
    progress.completed ||
    !chapter?.journey ||
    stage?.kind !== "encounter" ||
    !stage.optional ||
    stage.encounter.id !== route.encounterId ||
    progress.rewards[stage.encounter.id] ||
    (progress.encounterAttempts[stage.encounter.id] ?? 0) > 0
  ) {
    return save;
  }

  const expectedEffectKind =
    route.kind === "avoid" ? "avoid-optional-encounter" : "proceed-optional-encounter";
  const allowedByCatalog = target.actions.some((action) =>
    [action.onSuccess, action.onFailure].some(
      (effect) =>
        effect.kind === expectedEffectKind &&
        effect.encounterId === route.encounterId &&
        effect.eventId === route.eventId,
    ),
  );
  if (!allowedByCatalog) return save;

  const now = nowIso(timestamp);
  const exploration = ensureExplorationState(save);
  exploration.targets[target.id] = {
    ...existingRecord,
    route: {
      ...route,
      applied: true,
      appliedAt: now,
    },
  };

  if (route.kind === "avoid") {
    const nextStageId = stage.optional.skipToStageId;
    if (!chapter.journey.stages.some((item) => item.id === nextStageId)) {
      return save;
    }
    const events = [
      ...new Set([...progress.events, stage.optional.event, route.eventId]),
    ];
    const updatedProgress: CampaignJourneyProgress = {
      ...progress,
      stageId: nextStageId,
      completedStageIds: [...new Set([...progress.completedStageIds, stage.id])],
      events,
    };
    return bumpSave(
      save,
      {
        phase: "chapter_scene",
        exploration,
        journeys: {
          ...(save.journeys ?? {}),
          [progress.chapterId]: updatedProgress,
        },
        activeCombat: null,
        checkpoint: null,
        lastEncounterSummary: null,
      },
      now,
    );
  }

  // Falha social -> inicia o encontro opcional real previsto com checkpoint normal.
  const updatedProgress: CampaignJourneyProgress = {
    ...progress,
    events: [...new Set([...progress.events, route.eventId])],
  };
  const preCombatSave: CampaignSaveV1 = {
    ...save,
    exploration,
    journeys: {
      ...(save.journeys ?? {}),
      [progress.chapterId]: updatedProgress,
    },
  };
  return startJourneyEncounter(preCombatSave, now);
}

// ============================================================================
// Sinais de Percepção (§14) — notar primeiro, confirmar estímulo, investigar
// ============================================================================

function shuffleDeterministic(ids: readonly string[], seed: number): string[] {
  const rng = createRng(seed);
  const result = [...ids];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng.next() * (i + 1));
    [result[i], result[j]] = [result[j]!, result[i]!];
  }
  return result;
}

export function emitPerceptionSignal(
  save: CampaignSaveV1,
  signalId: string,
  sceneClock: number,
  timestamp?: string,
  seed?: number,
): CampaignSaveV1 {
  const spec = getPerceptionSignal(signalId);
  if (!spec || !Number.isFinite(sceneClock) || sceneClock < 0) return save;

  const location = getCurrentExplorationLocation(save);
  if (!location || location.chapterId !== spec.chapterId || location.stageId !== spec.stageId) {
    return save;
  }

  const occurrenceId = signalOccurrenceId(spec);
  if (save.exploration?.signals?.[occurrenceId]) {
    return save;
  }

  const exploration = ensureExplorationState(save, seed);
  const occurrenceSeed = hashExplorationSeed(
    exploration.campaignSeed,
    "signal",
    spec.chapterId,
    spec.stageId,
    spec.id,
    String(spec.version),
  );
  const occurrence: SignalOccurrence = {
    occurrenceId,
    signalId: spec.id,
    specVersion: EXPLORATION_VERSION,
    chapterId: spec.chapterId,
    stageId: spec.stageId,
    issuedAt: sceneClock,
    noticeClosesAt: sceneClock + spec.noticeWindowMs,
    status: "open",
    seed: occurrenceSeed,
    observers: {},
  };

  exploration.signals = {
    ...(exploration.signals ?? {}),
    [occurrenceId]: occurrence,
  };

  return bumpSave(save, { exploration }, timestamp);
}

export function reportNoticed(
  save: CampaignSaveV1,
  command: { occurrenceId: string; participantId?: string },
  sceneClock: number,
  timestamp?: string,
): CampaignSaveV1 {
  const participantId = command.participantId ?? DEFAULT_LOCAL_PARTICIPANT_ID;
  if (!isSafeParticipantId(participantId) || !Number.isFinite(sceneClock) || sceneClock < 0) {
    return save;
  }

  const existing = save.exploration?.signals?.[command.occurrenceId];
  if (!existing || existing.status !== "open") return save;
  const spec = getPerceptionSignal(existing.signalId);
  if (!spec) return save;

  const location = getCurrentExplorationLocation(save);
  if (
    !location ||
    location.chapterId !== existing.chapterId ||
    location.stageId !== existing.stageId
  ) {
    return save;
  }

  if (sceneClock < existing.issuedAt || sceneClock > existing.noticeClosesAt) {
    return save;
  }

  // Uma declaração por participante/ocorrência (idempotente).
  if (existing.observers[participantId]) return save;

  const optionOrder = shuffleDeterministic(
    spec.confirmation.options.map((option) => option.id),
    hashExplorationSeed(existing.seed, participantId, "options"),
  );

  const observer: ObserverSignalState = {
    status: "noticed",
    noticedAt: sceneClock,
    answerClosesAt: sceneClock + spec.answerWindowMs,
    optionOrder,
  };

  const exploration = ensureExplorationState(save);
  exploration.signals = {
    ...(exploration.signals ?? {}),
    [existing.occurrenceId]: {
      ...existing,
      observers: {
        ...existing.observers,
        [participantId]: observer,
      },
    },
  };

  return bumpSave(save, { exploration }, timestamp);
}

export function confirmPerception(
  save: CampaignSaveV1,
  command: { occurrenceId: string; optionId: string; participantId?: string },
  sceneClock: number,
  timestamp?: string,
): CampaignSaveV1 {
  const participantId = command.participantId ?? DEFAULT_LOCAL_PARTICIPANT_ID;
  if (!isSafeParticipantId(participantId) || !Number.isFinite(sceneClock) || sceneClock < 0) {
    return save;
  }

  const existing = save.exploration?.signals?.[command.occurrenceId];
  if (!existing) return save;
  const spec = getPerceptionSignal(existing.signalId);
  if (!spec) return save;

  const location = getCurrentExplorationLocation(save);
  if (
    !location ||
    location.chapterId !== existing.chapterId ||
    location.stageId !== existing.stageId
  ) {
    return save;
  }

  const observer = existing.observers[participantId];
  if (!observer || observer.status !== "noticed") return save;
  if (!spec.confirmation.options.some((opt) => opt.id === command.optionId)) return save;

  const exploration = ensureExplorationState(save);
  let nextObserver: ObserverSignalState;

  if (observer.answerClosesAt !== undefined && sceneClock > observer.answerClosesAt) {
    nextObserver = {
      ...observer,
      status: "expired",
    };
  } else if (command.optionId === spec.confirmation.correctOptionId) {
    nextObserver = {
      ...observer,
      status: "confirmed",
      selectedOptionId: command.optionId,
      confirmedAt: sceneClock,
      confirmationMethod: "choice",
    };
  } else {
    nextObserver = {
      ...observer,
      status: "not-confirmed",
      selectedOptionId: command.optionId,
    };
  }

  exploration.signals = {
    ...(exploration.signals ?? {}),
    [existing.occurrenceId]: {
      ...existing,
      observers: {
        ...existing.observers,
        [participantId]: nextObserver,
      },
    },
  };

  return bumpSave(save, { exploration }, timestamp);
}

/**
 * Confirmação assistida (§14.3): opção acessível legítima sem quiz sensorial
 * e sem pressão de tempo rígida enquanto a cena permanecer ativa.
 */
export function confirmPerceptionAssisted(
  save: CampaignSaveV1,
  command: { occurrenceId: string; participantId?: string },
  sceneClock: number,
  timestamp?: string,
): CampaignSaveV1 {
  const participantId = command.participantId ?? DEFAULT_LOCAL_PARTICIPANT_ID;
  if (!isSafeParticipantId(participantId) || !Number.isFinite(sceneClock) || sceneClock < 0) {
    return save;
  }

  const existing = save.exploration?.signals?.[command.occurrenceId];
  if (!existing || existing.status === "scheduled") return save;
  const spec = getPerceptionSignal(existing.signalId);
  if (!spec || !spec.confirmation.assistedModeAllowed) return save;

  const location = getCurrentExplorationLocation(save);
  if (
    !location ||
    location.chapterId !== existing.chapterId ||
    location.stageId !== existing.stageId
  ) {
    return save;
  }

  const prevObserver = existing.observers[participantId];
  if (
    prevObserver &&
    (prevObserver.status === "confirmed" ||
      prevObserver.status === "not-confirmed" ||
      prevObserver.status === "resolved")
  ) {
    return save;
  }

  const nextObserver: ObserverSignalState = {
    status: "confirmed",
    noticedAt: prevObserver?.noticedAt ?? sceneClock,
    confirmedAt: sceneClock,
    confirmationMethod: "assisted",
  };

  const exploration = ensureExplorationState(save);
  exploration.signals = {
    ...(exploration.signals ?? {}),
    [existing.occurrenceId]: {
      ...existing,
      observers: {
        ...existing.observers,
        [participantId]: nextObserver,
      },
    },
  };

  return bumpSave(save, { exploration }, timestamp);
}

export function resolvePerceptionSkill(
  save: CampaignSaveV1,
  command: {
    occurrenceId: string;
    actorId: string;
    actionId: string;
    participantId?: string;
  },
  timestamp?: string,
): CampaignSaveV1 {
  const participantId = command.participantId ?? DEFAULT_LOCAL_PARTICIPANT_ID;
  if (!isSafeParticipantId(participantId)) return save;

  const existing = save.exploration?.signals?.[command.occurrenceId];
  if (!existing) return save;
  const spec = getPerceptionSignal(existing.signalId);
  if (!spec) return save;

  const observer = existing.observers[participantId];
  if (!observer || observer.status !== "confirmed") return save;

  const target = getExplorationTarget(spec.targetId);
  const action = target?.actions.find((item) => item.id === command.actionId);
  if (!target || !action || !spec.eligibleSkills.includes(action.skillId)) return save;

  const afterRoll = resolveExplorationCheck(
    save,
    {
      targetId: target.id,
      actionId: action.id,
      characterId: command.actorId,
      participantId,
      allowIndependentSignalRoll: true,
    },
    timestamp,
  );
  if (afterRoll === save) return save;

  const actorKey = target.attemptPolicy === "once-per-party" ? "party" : command.actorId;
  const rollRef = `${target.id}:${actorKey}`;
  const targetRecord = afterRoll.exploration?.targets[target.id];
  const exploration = ensureExplorationState(afterRoll);
  const updatedOcc = exploration.signals?.[existing.occurrenceId] ?? existing;

  exploration.signals = {
    ...(exploration.signals ?? {}),
    [existing.occurrenceId]: {
      ...updatedOcc,
      sharedEffectApplied: Boolean(updatedOcc.sharedEffectApplied || targetRecord?.resolved),
      observers: {
        ...updatedOcc.observers,
        [participantId]: {
          ...observer,
          status: "resolved",
          actorId: command.actorId,
          rollRef,
          outcomeApplied: true,
        },
      },
    },
  };

  return {
    ...afterRoll,
    exploration,
  };
}

export function closeExpiredSignals(
  save: CampaignSaveV1,
  sceneClock: number,
  timestamp?: string,
): CampaignSaveV1 {
  if (!save.exploration?.signals || !Number.isFinite(sceneClock) || sceneClock < 0) return save;

  let changed = false;
  const nextSignals: Record<string, SignalOccurrence> = {};

  for (const [id, occurrence] of Object.entries(save.exploration.signals)) {
    let occChanged = false;
    let nextStatus = occurrence.status;
    if (occurrence.status === "open" && sceneClock > occurrence.noticeClosesAt) {
      nextStatus = "closed";
      occChanged = true;
    }

    const nextObservers: Record<string, ObserverSignalState> = {};
    for (const [participantId, observer] of Object.entries(occurrence.observers)) {
      if (
        observer.status === "noticed" &&
        observer.answerClosesAt !== undefined &&
        sceneClock > observer.answerClosesAt
      ) {
        nextObservers[participantId] = { ...observer, status: "expired" };
        occChanged = true;
      } else {
        nextObservers[participantId] = observer;
      }
    }

    if (occChanged) {
      changed = true;
      nextSignals[id] = {
        ...occurrence,
        status: nextStatus,
        observers: nextObservers,
      };
    } else {
      nextSignals[id] = occurrence;
    }
  }

  if (!changed) return save;
  const exploration = ensureExplorationState(save);
  exploration.signals = nextSignals;
  return bumpSave(save, { exploration }, timestamp);
}

/**
 * Visão pública do sinal ativo na cena atual para um participante.
 * Nunca expõe `correctOptionId` nem opções de outros participantes.
 */
export function getActivePerceptionSignalView(
  save: CampaignSaveV1,
  participantId: string = DEFAULT_LOCAL_PARTICIPANT_ID,
): PublicPerceptionSignalView | null {
  const location = getCurrentExplorationLocation(save);
  if (!location || !save.exploration?.signals) return null;

  for (const occurrence of Object.values(save.exploration.signals)) {
    if (
      occurrence.chapterId !== location.chapterId ||
      occurrence.stageId !== location.stageId
    ) {
      continue;
    }
    const spec = getPerceptionSignal(occurrence.signalId);
    if (!spec) continue;

    const observer = occurrence.observers[participantId];
    let options: PerceptionSignalOption[] | undefined;
    if (observer?.status === "noticed" && observer.optionOrder) {
      const optionById = new Map(spec.confirmation.options.map((opt) => [opt.id, opt]));
      options = observer.optionOrder
        .map((id) => optionById.get(id))
        .filter((opt): opt is PerceptionSignalOption => Boolean(opt));
    }

    return {
      occurrenceId: occurrence.occurrenceId,
      signalId: spec.id,
      cue: spec.cue,
      status: occurrence.status,
      issuedAt: occurrence.issuedAt,
      noticeClosesAt: occurrence.noticeClosesAt,
      targetId: spec.targetId,
      assistedModeAllowed: spec.confirmation.assistedModeAllowed,
      prompt: spec.confirmation.prompt,
      ...(observer
        ? {
            observer: {
              status: observer.status,
              noticedAt: observer.noticedAt,
              ...(observer.answerClosesAt !== undefined
                ? { answerClosesAt: observer.answerClosesAt }
                : {}),
              ...(options ? { options } : {}),
              ...(observer.selectedOptionId
                ? { selectedOptionId: observer.selectedOptionId }
                : {}),
              ...(observer.confirmationMethod
                ? { confirmationMethod: observer.confirmationMethod }
                : {}),
              ...(observer.actorId ? { actorId: observer.actorId } : {}),
              ...(observer.rollRef ? { rollRef: observer.rollRef } : {}),
            },
          }
        : {}),
    };
  }

  return null;
}

export function getPendingSignalsForCurrentLocation(save: CampaignSaveV1): PerceptionSignalSpec[] {
  const location = getCurrentExplorationLocation(save);
  if (!location) return [];
  return PERCEPTION_SIGNALS.filter((signal) => {
    if (signal.chapterId !== location.chapterId || signal.stageId !== location.stageId) {
      return false;
    }
    return !save.exploration?.signals?.[signalOccurrenceId(signal)];
  });
}
