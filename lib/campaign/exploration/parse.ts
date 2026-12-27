import { DIFFICULTIES } from "../adaptive";
import type { CampaignDifficulty } from "../types";
import { getExplorationTarget, getPerceptionSignal } from "./catalog";
import {
  EXPLORATION_UTILITY_VERSION,
  type ExplorationUtilityState,
} from "./utility-spells-types";
import {
  EXPLORATION_SKILLS,
  EXPLORATION_VERSION,
  type CampaignExplorationState,
  type ExplorationRoll,
  type ExplorationSkill,
  type ExplorationTargetRecord,
  type ExplorationTargetRoute,
  type ExplorationTargetSpec,
  type ObserverSignalState,
  type ObserverSignalStatus,
  type SignalOccurrence,
} from "./types";

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const VALID_SKILLS = new Set<string>(EXPLORATION_SKILLS);
const VALID_DIFFICULTIES = new Set<string>(DIFFICULTIES.map((d) => d.id));
const VALID_SIGNAL_STATUS = new Set<SignalOccurrence["status"]>(["scheduled", "open", "closed"]);
const VALID_OBSERVER_STATUS = new Set<ObserverSignalStatus>([
  "noticed",
  "confirmed",
  "not-confirmed",
  "expired",
  "resolved",
]);

function isSafeKey(key: string): boolean {
  return key.length > 0 && key.length <= 128 && !FORBIDDEN_KEYS.has(key);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isSafeInt(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max;
}

function legalEventIdsForTarget(spec: ExplorationTargetSpec): Set<string> {
  const ids = new Set<string>();
  for (const action of spec.actions) {
    for (const effect of [action.onSuccess, action.onFailure]) {
      if (
        effect.kind === "discovery" ||
        effect.kind === "avoid-optional-encounter" ||
        effect.kind === "proceed-optional-encounter"
      ) {
        ids.add(effect.eventId);
      } else if (effect.kind === "hint") {
        ids.add(effect.clueId);
      }
    }
  }
  return ids;
}

function isAllowedRouteForTarget(
  spec: ExplorationTargetSpec,
  route: Partial<ExplorationTargetRoute>,
): route is ExplorationTargetRoute {
  if (
    (route.kind !== "avoid" && route.kind !== "encounter") ||
    typeof route.encounterId !== "string" ||
    typeof route.eventId !== "string" ||
    typeof route.confirmLabel !== "string" ||
    typeof route.applied !== "boolean"
  ) {
    return false;
  }
  const expectedEffectKind =
    route.kind === "avoid" ? "avoid-optional-encounter" : "proceed-optional-encounter";
  return spec.actions.some((action) =>
    [action.onSuccess, action.onFailure].some(
      (effect) =>
        effect.kind === expectedEffectKind &&
        effect.encounterId === route.encounterId &&
        effect.eventId === route.eventId,
    ),
  );
}

function parseRoll(
  raw: unknown,
  spec: ExplorationTargetSpec,
  actorKey: string,
): ExplorationRoll | null {
  if (!isRecord(raw)) return null;
  if (raw.targetId !== spec.id || raw.targetVersion !== EXPLORATION_VERSION) return null;
  if (typeof raw.actionId !== "string" || typeof raw.skillId !== "string") return null;
  if (!VALID_SKILLS.has(raw.skillId)) return null;

  const action = spec.actions.find((item) => item.id === raw.actionId);
  if (!action || action.skillId !== raw.skillId) return null;

  if (typeof raw.characterId !== "string" || !isSafeKey(raw.characterId)) return null;
  if (spec.attemptPolicy === "once-per-hero" && raw.characterId !== actorKey) return null;
  if (spec.attemptPolicy === "once-per-party" && actorKey !== "party") return null;

  if (typeof raw.characterName !== "string" || raw.characterName.trim().length === 0) return null;
  if (!isSafeInt(raw.seed, 1, 0xffffffff)) return null;
  if (!isSafeInt(raw.d20, 1, 20)) return null;
  if (!isSafeInt(raw.bonus, -50, 100)) return null;
  if (!isSafeInt(raw.total, -50, 150)) return null;
  if (raw.total !== raw.d20 + raw.bonus) return null;
  if (!isSafeInt(raw.dc, 1, 100)) return null;
  if (typeof raw.success !== "boolean") return null;
  const isOpposed = action.check.kind === "opposed";
  const validSuccess = isOpposed
    ? raw.total > raw.dc
      ? raw.success === true
      : raw.total < raw.dc
        ? raw.success === false
        : true
    : raw.success === (raw.total >= raw.dc);
  if (!validSuccess) return null;
  if (typeof raw.rolledAt !== "string" || raw.rolledAt.length === 0) return null;
  if (typeof raw.difficulty !== "string" || !VALID_DIFFICULTIES.has(raw.difficulty)) return null;

  const opponentRoll = raw.opponentRoll;
  const opponentBonus = raw.opponentBonus;
  if (opponentRoll !== undefined && !isSafeInt(opponentRoll, 1, 20)) return null;
  if (opponentBonus !== undefined && !isSafeInt(opponentBonus, -50, 100)) return null;
  const opposedWinner =
    raw.opposedWinner === "actor" || raw.opposedWinner === "target"
      ? raw.opposedWinner
      : undefined;
  const opposedRerolls = isSafeInt(raw.opposedRerolls, 1, 50) ? raw.opposedRerolls : undefined;

  return {
    targetId: spec.id,
    targetVersion: EXPLORATION_VERSION,
    actionId: action.id,
    skillId: action.skillId as ExplorationSkill,
    characterId: raw.characterId,
    characterName: raw.characterName.slice(0, 80),
    seed: raw.seed,
    d20: raw.d20,
    bonus: raw.bonus,
    total: raw.total,
    dc: raw.dc,
    success: raw.success,
    rolledAt: raw.rolledAt,
    difficulty: raw.difficulty as CampaignDifficulty,
    ...(typeof raw.adaptationNote === "string" && raw.adaptationNote.length > 0
      ? { adaptationNote: raw.adaptationNote }
      : {}),
    ...(opponentRoll !== undefined ? { opponentRoll } : {}),
    ...(opponentBonus !== undefined ? { opponentBonus } : {}),
    ...(opposedWinner ? { opposedWinner } : {}),
    ...(opposedRerolls !== undefined ? { opposedRerolls } : {}),
    ...(isRecord(raw.trapResolution) &&
    typeof raw.trapResolution.trapId === "string" &&
    typeof raw.trapResolution.trapName === "string" &&
    typeof raw.trapResolution.damageDice === "string" &&
    isSafeInt(raw.trapResolution.baseDamage, 0, 500) &&
    Array.isArray(raw.trapResolution.outcomes)
      ? { trapResolution: raw.trapResolution as unknown as ExplorationRoll["trapResolution"] }
      : {}),
  };
}

function parseTargetRecord(key: string, raw: unknown): ExplorationTargetRecord | null {
  if (!isSafeKey(key) || !isRecord(raw)) return null;
  const spec = getExplorationTarget(key);
  if (!spec) return null;
  if (
    raw.targetId !== spec.id ||
    raw.chapterId !== spec.chapterId ||
    raw.stageId !== spec.stageId ||
    raw.version !== EXPLORATION_VERSION
  ) {
    return null;
  }

  const actionIds = new Set(spec.actions.map((action) => action.id));
  const dcSnapshot: Record<string, number> = {};
  if (isRecord(raw.dcSnapshot)) {
    for (const [actionId, value] of Object.entries(raw.dcSnapshot)) {
      if (isSafeKey(actionId) && actionIds.has(actionId) && isSafeInt(value, 1, 100)) {
        dcSnapshot[actionId] = value;
      }
    }
  }

  const rolls: Record<string, ExplorationRoll> = {};
  if (isRecord(raw.rolls)) {
    for (const [actorKey, rollRaw] of Object.entries(raw.rolls)) {
      if (!isSafeKey(actorKey)) continue;
      const parsedRoll = parseRoll(rollRaw, spec, actorKey);
      if (parsedRoll) {
        rolls[actorKey] = parsedRoll;
      }
    }
  }

  const legalEvents = legalEventIdsForTarget(spec);
  const resolvedEventIds = Array.isArray(raw.resolvedEventIds)
    ? [
        ...new Set(
          raw.resolvedEventIds.filter(
            (id): id is string => typeof id === "string" && legalEvents.has(id),
          ),
        ),
      ]
    : [];

  let route: ExplorationTargetRoute | undefined;
  if (raw.route !== undefined) {
    if (!isRecord(raw.route) || !isAllowedRouteForTarget(spec, raw.route)) {
      return null;
    }
    // Route requires a matching persisted roll so forged saves cannot jump directly to avoid.
    if (Object.keys(rolls).length === 0) {
      return null;
    }
    route = {
      kind: raw.route.kind,
      encounterId: raw.route.encounterId,
      eventId: raw.route.eventId,
      confirmLabel: raw.route.confirmLabel,
      applied: raw.route.applied,
      ...(typeof raw.route.appliedAt === "string" ? { appliedAt: raw.route.appliedAt } : {}),
    };
  }

  const resolved = raw.resolved === true && (Object.keys(rolls).length > 0 || resolvedEventIds.length > 0);

  return {
    targetId: spec.id,
    chapterId: spec.chapterId,
    stageId: spec.stageId,
    version: EXPLORATION_VERSION,
    dcSnapshot,
    rolls,
    resolved,
    resolvedEventIds,
    ...(route ? { route } : {}),
  };
}

function parseSignalOccurrence(key: string, raw: unknown): SignalOccurrence | null {
  if (!isSafeKey(key) || !isRecord(raw)) return null;
  if (typeof raw.signalId !== "string") return null;
  const spec = getPerceptionSignal(raw.signalId);
  if (!spec) return null;
  if (
    raw.occurrenceId !== key ||
    raw.specVersion !== EXPLORATION_VERSION ||
    raw.chapterId !== spec.chapterId ||
    raw.stageId !== spec.stageId ||
    typeof raw.status !== "string" ||
    !VALID_SIGNAL_STATUS.has(raw.status as SignalOccurrence["status"])
  ) {
    return null;
  }
  if (
    typeof raw.issuedAt !== "number" ||
    !Number.isFinite(raw.issuedAt) ||
    raw.issuedAt < 0 ||
    typeof raw.noticeClosesAt !== "number" ||
    !Number.isFinite(raw.noticeClosesAt) ||
    raw.noticeClosesAt < raw.issuedAt ||
    !isSafeInt(raw.seed, 1, 0xffffffff)
  ) {
    return null;
  }

  const validOptionIds = new Set(spec.confirmation.options.map((opt) => opt.id));
  const observers: Record<string, ObserverSignalState> = {};
  if (isRecord(raw.observers)) {
    for (const [participantId, obsRaw] of Object.entries(raw.observers)) {
      if (!isSafeKey(participantId) || !isRecord(obsRaw)) continue;
      if (
        typeof obsRaw.status !== "string" ||
        !VALID_OBSERVER_STATUS.has(obsRaw.status as ObserverSignalStatus) ||
        typeof obsRaw.noticedAt !== "number" ||
        !Number.isFinite(obsRaw.noticedAt) ||
        obsRaw.noticedAt < 0
      ) {
        continue;
      }

      let optionOrder: string[] | undefined;
      if (Array.isArray(obsRaw.optionOrder)) {
        const filtered = obsRaw.optionOrder.filter(
          (id): id is string => typeof id === "string" && validOptionIds.has(id),
        );
        const unique = [...new Set(filtered)];
        if (unique.length === validOptionIds.size) {
          optionOrder = unique;
        }
      }

      const selectedOptionId =
        typeof obsRaw.selectedOptionId === "string" && validOptionIds.has(obsRaw.selectedOptionId)
          ? obsRaw.selectedOptionId
          : undefined;

      const confirmationMethod =
        obsRaw.confirmationMethod === "choice" || obsRaw.confirmationMethod === "assisted"
          ? obsRaw.confirmationMethod
          : undefined;

      observers[participantId] = {
        status: obsRaw.status as ObserverSignalStatus,
        noticedAt: obsRaw.noticedAt,
        ...(typeof obsRaw.answerClosesAt === "number" &&
        Number.isFinite(obsRaw.answerClosesAt) &&
        obsRaw.answerClosesAt >= obsRaw.noticedAt
          ? { answerClosesAt: obsRaw.answerClosesAt }
          : {}),
        ...(optionOrder ? { optionOrder } : {}),
        ...(selectedOptionId ? { selectedOptionId } : {}),
        ...(typeof obsRaw.confirmedAt === "number" && Number.isFinite(obsRaw.confirmedAt)
          ? { confirmedAt: obsRaw.confirmedAt }
          : {}),
        ...(confirmationMethod ? { confirmationMethod } : {}),
        ...(typeof obsRaw.actorId === "string" && isSafeKey(obsRaw.actorId)
          ? { actorId: obsRaw.actorId }
          : {}),
        ...(typeof obsRaw.rollRef === "string" && obsRaw.rollRef.length <= 160
          ? { rollRef: obsRaw.rollRef }
          : {}),
        ...(obsRaw.outcomeApplied === true ? { outcomeApplied: true } : {}),
      };
    }
  }

  return {
    occurrenceId: key,
    signalId: spec.id,
    specVersion: EXPLORATION_VERSION,
    chapterId: spec.chapterId,
    stageId: spec.stageId,
    issuedAt: raw.issuedAt,
    noticeClosesAt: raw.noticeClosesAt,
    status: raw.status as SignalOccurrence["status"],
    seed: raw.seed,
    ...(raw.sharedEffectApplied === true ? { sharedEffectApplied: true } : {}),
    observers,
  };
}

/**
 * Sanitiza o estado adicional de exploração do CampaignSaveV1 sem nunca
 * comprometer capítulos, combates, fichas ou recompensas de saves antigos.
 */
export function parseExplorationState(raw: unknown): CampaignExplorationState | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (!isRecord(raw)) return undefined;
  if (raw.version !== EXPLORATION_VERSION) return undefined;
  if (!isSafeInt(raw.campaignSeed, 1, 0xffffffff)) return undefined;

  const targets: Record<string, ExplorationTargetRecord> = {};
  if (isRecord(raw.targets)) {
    for (const [key, value] of Object.entries(raw.targets)) {
      const record = parseTargetRecord(key, value);
      if (record) {
        targets[key] = record;
      }
    }
  }

  let signals: Record<string, SignalOccurrence> | undefined;
  if (isRecord(raw.signals)) {
    const parsedSignals: Record<string, SignalOccurrence> = {};
    for (const [key, value] of Object.entries(raw.signals)) {
      const occurrence = parseSignalOccurrence(key, value);
      if (occurrence) {
        parsedSignals[key] = occurrence;
      }
    }
    if (Object.keys(parsedSignals).length > 0) {
      signals = parsedSignals;
    }
  }

  const parseSkillRollList = (listRaw: unknown) => {
    if (!Array.isArray(listRaw)) return undefined;
    const valid = listRaw.filter(
      (item) =>
        isRecord(item) &&
        typeof item.id === "string" &&
        (item.kind === "skill" || item.kind === "opposed") &&
        typeof item.actorId === "string" &&
        isRecord(item.continuation) &&
        item.continuation.kind === "exploration-skill-check",
    );
    return valid.length > 0 ? (valid as CampaignExplorationState["pendingRolls"]) : undefined;
  };
  const pendingRolls = parseSkillRollList(raw.pendingRolls);
  const resolvedRolls = parseSkillRollList(raw.resolvedRolls);

  const parseTrapRollList = (listRaw: unknown) => {
    if (!Array.isArray(listRaw)) return undefined;
    const valid = listRaw.filter(
      (item) =>
        isRecord(item) &&
        typeof item.id === "string" &&
        item.kind === "save" &&
        item.subkind === "trap-save" &&
        typeof item.actorId === "string" &&
        isRecord(item.continuation) &&
        item.continuation.kind === "exploration-trap-save",
    );
    return valid.length > 0 ? (valid as CampaignExplorationState["pendingTrapRolls"]) : undefined;
  };
  const pendingTrapRolls = parseTrapRollList(raw.pendingTrapRolls);
  const resolvedTrapRolls = parseTrapRollList(raw.resolvedTrapRolls);

  const parseUtilitySpells = (uRaw: unknown): ExplorationUtilityState | undefined => {
    if (!isRecord(uRaw)) return undefined;
    if (uRaw.version !== EXPLORATION_UTILITY_VERSION) return undefined;
    if (!isSafeInt(uRaw.actionSeq, 0, 10_000_000)) return undefined;
    if (
      !Array.isArray(uRaw.settledCommandKeys) ||
      !isRecord(uRaw.activeDetectMagicByHero) ||
      !isRecord(uRaw.activeReadMagicByHero) ||
      !isRecord(uRaw.knownInscriptionsByHero) ||
      !isRecord(uRaw.purifiedTargetsByKey) ||
      !Array.isArray(uRaw.pendingRolls) ||
      !Array.isArray(uRaw.resolvedRolls) ||
      !Array.isArray(uRaw.manualAdjudications) ||
      !Array.isArray(uRaw.journal)
    ) {
      return undefined;
    }
    const checkSafeKeys = (rec: Record<string, unknown>): boolean =>
      Object.keys(rec).every((k) => isSafeKey(k));
    if (
      !checkSafeKeys(uRaw.activeDetectMagicByHero) ||
      !checkSafeKeys(uRaw.activeReadMagicByHero) ||
      !checkSafeKeys(uRaw.knownInscriptionsByHero) ||
      !checkSafeKeys(uRaw.purifiedTargetsByKey) ||
      (uRaw.contaminatedOwnSuppliesByKey !== undefined &&
        (!isRecord(uRaw.contaminatedOwnSuppliesByKey) ||
          !checkSafeKeys(uRaw.contaminatedOwnSuppliesByKey))) ||
      (uRaw.purifyLedgersByCastId !== undefined &&
        (!isRecord(uRaw.purifyLedgersByCastId) || !checkSafeKeys(uRaw.purifyLedgersByCastId)))
    ) {
      return undefined;
    }
    return structuredClone(uRaw as unknown as ExplorationUtilityState);
  };
  const utilitySpells = parseUtilitySpells(raw.utilitySpells);

  return {
    version: EXPLORATION_VERSION,
    campaignSeed: raw.campaignSeed,
    targets,
    ...(signals ? { signals } : {}),
    ...(pendingRolls ? { pendingRolls } : {}),
    ...(resolvedRolls ? { resolvedRolls } : {}),
    ...(pendingTrapRolls ? { pendingTrapRolls } : {}),
    ...(resolvedTrapRolls ? { resolvedTrapRolls } : {}),
    ...(utilitySpells ? { utilitySpells } : {}),
  };
}
