import { rollDie, type Rng } from "@/lib/rules/dice";
import type { Combatant, CombatState, RollModifier, SaveType } from "@/lib/rules/types";
import {
  DEFAULT_INTERACTIVE_ROLL_TIMEOUT_MS,
  INTERACTIVE_ROLL_SCHEMA_VERSION,
  MAX_RECENT_RESOLVED_ROLLS,
  type CanonicalRollResult,
  type DcVisibility,
  type InitiativeRollEntry,
  type InteractiveRollConfig,
  type InteractiveRollKind,
  type InteractiveRollsState,
  type PendingRollRequest,
  type RollContinuation,
  type RollVisibility,
} from "./types";

const FORBIDDEN_CLIENT_ROLL_FIELDS = new Set([
  "dieValue",
  "rollValue",
  "natural",
  "naturalRoll",
  "naturalRolls",
  "dice",
  "roll",
  "total",
  "bonus",
  "dc",
  "formula",
  "passed",
  "result",
  "modifiers",
  "forcedRoll",
  "seed",
  "rngState",
]);

const FORBIDDEN_CLIENT_HOST_ACTION_FIELDS = new Set([
  "alignWeaponMesaOwner","alignWeaponMesaRunId","alignWeaponMesaVerifiedEffects","mesaAlignWeaponCarry",
  "majorCloakMesaOwner",
  "weaponThrowingPractice","weaponThrowingArena","weaponInFlight","weaponThrownEmptyHand","weaponPropertyRuntimeVersion","weaponDefendingAllocation","weaponElementCommands","weaponAlignmentSources","weaponAlignmentHpDeltaApplied",
  "fleshrakerPoisonPractice","fleshrakerPounceTripPractice","fleshrakerStoryTrip","fleshrakerOverlapView","fleshrakerPounceGrapplePractice","fleshrakerPinnedRakePractice","fleshrakerPounceGrappleLedger","fleshrakerPoisonExposureTurnIndex","fleshrakerSecondary",
  "hostOrigin",
  "perception",
  "perceivedCombatantIds",
  "perceivedObjectIds",
  "outcome",
  "outcomes",
  "rolls",
  "damageRoll",
  "srChecks",
  "srOutcomes",
  "srPreResolvedOutcomes",
  "srBatchFocusPosition",
  "srBatchFocusElevationFeet",
  "srBatchSnapshotTargetIds",
  "srBatchHiddenTargetIds",
  "frozenPlan",
  "execution",
  "executionReceipt",
  "casterLevelOverride",
  "effectiveSpellLevel",
  "spellSchool",
  "spellAbilityOverride",
  "originProgressionId",
  "originListId",
  "originKind",
  "domainRestricted",
  "slotCircle",
  "viaAnyspell",
  "effectiveMetamagic",
  "saveDc",
  "spontaneousInflictAuthorized",
  "allowGmArbitrationOnPc",
  "bypassInteractivePrompt",
  "aiAuto",
  "rollResolutionSource",
  "rollResolvedByUserId",
  "dieValue",
  "rollValue",
  "natural",
  "naturalRoll",
  "naturalRolls",
  "dice",
  "roll",
  "total",
  "bonus",
  "dc",
  "formula",
  "passed",
  "result",
  "modifiers",
  "forcedRoll",
  "seed",
  "rngState",
]);

/**
 * Rejeita payloads adulterados enviados por clientes tentando injetar valor de dado,
 * fórmula, CD, modificador ou resultado.
 */
export function detectTamperedRollPayload(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return "Payload de rolagem inválido.";
  for (const key of Object.keys(payload as Record<string, unknown>)) {
    if (FORBIDDEN_CLIENT_ROLL_FIELDS.has(key)) {
      return `Campo proibido no payload de rolagem: "${key}". O dado é rolado exclusivamente pelo motor canônico.`;
    }
  }
  return null;
}

/**
 * Rejeita payloads de `CombatAction` enviados por clientes contendo metadados exclusivos do host
 * (origem canônica, percepção, outcomes, rolagens pré-resolvidas ou plano congelado).
 */
export function detectTamperedCombatActionPayload(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return "Ação de combate inválida.";
  for (const key of Object.keys(payload as Record<string, unknown>)) {
    if (FORBIDDEN_CLIENT_HOST_ACTION_FIELDS.has(key)) {
      return `Campo proibido no payload da ação: "${key}". Origem, percepção e resultados pertencem exclusivamente ao servidor.`;
    }
  }
  return null;
}

export function createInteractiveRollsState(
  config: InteractiveRollConfig,
  phase: "initiative" | "combat" = "initiative",
): InteractiveRollsState {
  const defaultTimeoutMs = Math.max(
    1_000,
    Math.floor(config.defaultTimeoutMs ?? DEFAULT_INTERACTIVE_ROLL_TIMEOUT_MS),
  );
  return {
    schemaVersion: INTERACTIVE_ROLL_SCHEMA_VERSION,
    enabled: true,
    phase,
    timerMode: config.timerMode ?? "timed-10s",
    timerPaused: false,
    defaultTimeoutMs,
    ...(config.encounterId ? { encounterId: config.encounterId } : {}),
    ...(config.sessionId ? { sessionId: config.sessionId } : {}),
    ...(config.hideSaveDcFromPlayers ? { hideSaveDcFromPlayers: true } : {}),
    ...(config.gmUnitControl ? { gmUnitControl: { ...config.gmUnitControl } } : {}),
    ...(config.autoDelegatedActorIds?.length
      ? { autoDelegatedActorIds: [...config.autoDelegatedActorIds] }
      : {}),
    ...(config.gmDelegatedActorIds?.length
      ? { gmDelegatedActorIds: [...config.gmDelegatedActorIds] }
      : {}),
    nextSeq: 1,
    revision: 1,
    pending: [],
    recentResolved: [],
    ...(phase === "initiative" ? { initiativeRolls: {} } : {}),
  };
}

export function isInteractiveRollsEnabled(state: Pick<CombatState, "interactiveRolls">): boolean {
  return Boolean(state.interactiveRolls?.enabled);
}

export function hasBlockingPendingRolls(state: Pick<CombatState, "interactiveRolls">): boolean {
  const ir = state.interactiveRolls;
  if (!ir?.enabled) return false;
  if (ir.phase === "initiative") return true;
  return ir.pending.some((req) => req.status === "pending" && req.blocksTurnProgression);
}

/**
 * Indica se há continuações obrigatórias de combate (rolagens P2/P3/área/opostos/RM ou reações
 * pendentes) que ainda precisam ser resolvidas ou canceladas pela regra antes de encerrar o combate.
 * Exclui `dying-stabilize` e `initiative` para preservar o fluxo canônico de estabilização e início.
 */
export function hasPendingCombatResolution(
  state: Pick<CombatState, "interactiveRolls" | "pendingAoo" | "pendingHellfireShield">,
): boolean {
  if (state.pendingAoo || state.pendingHellfireShield) return true;
  const ir = state.interactiveRolls;
  if (!ir?.enabled) return false;
  if(ir.pendingR4Cast)return true;
  if (ir.pendingSpellSrBatches && Object.keys(ir.pendingSpellSrBatches).length > 0) {
    return true;
  }
  return ir.pending.some(
    (req) =>
      req.status === "pending" &&
      req.blocksTurnProgression &&
      req.kind !== "dying-stabilize" &&
      req.kind !== "initiative",
  );
}

export function isInitiativePending(state: Pick<CombatState, "interactiveRolls">): boolean {
  return Boolean(state.interactiveRolls?.enabled && state.interactiveRolls.phase === "initiative");
}

/**
 * Determina quem controla a rolagem de um combatente conforme as políticas:
 * - PC ou companheiro animal (Dino) com dono humano -> "player" (salvo delegação explícita de ausente)
 * - PC ausente em delegação `game_ai` -> "ai"
 * - PC ausente em delegação `gm_manual` -> "gm"
 * - Monstro/NPC de Mesa GM com `gmUnitControl[id] === "gm"` -> "gm" (quando explícito) ou "ai"
 * - Monstro padrão -> "ai"
 */
export function isPlayerRollActor(combatant: Combatant, hasExplicitNpcControl = false): boolean {
  // Player ownership or companion identity always wins. Only a class NPC
  // built by the GM encounter constructor with explicit unit control may
  // use PC-style vitality without being treated as a player.
  if (combatant.ownerId || combatant.companionMeta) return true;
  return combatant.kind === "pc" && !(combatant.gmNpcClass === true && hasExplicitNpcControl);
}

export function resolveRollControllerForCombatant(
  combatant: Combatant,
  ir: Pick<
    InteractiveRollsState,
    "gmUnitControl" | "autoDelegatedActorIds" | "gmDelegatedActorIds"
  >,
): "player" | "gm" | "ai" {
  const control = ir.gmUnitControl?.[combatant.id];
  const isHumanPlayable = isPlayerRollActor(combatant, control === "gm" || control === "ai");

  if (isHumanPlayable) {
    if (ir.autoDelegatedActorIds?.includes(combatant.id)) return "ai";
    if (ir.gmDelegatedActorIds?.includes(combatant.id)) return "gm";
    return "player";
  }

  // NPCs / Monstros sem dono humano:
  if (ir.gmUnitControl?.[combatant.id] === "gm") {
    return "gm";
  }
  return "ai";
}

export function shouldPromptInteractiveRollForCombatant(
  state: CombatState,
  combatant: Combatant,
  options?: { allowGmNpcPrompt?: boolean },
): boolean {
  const ir = state.interactiveRolls;
  if (!ir?.enabled) return false;
  const controller = resolveRollControllerForCombatant(combatant, ir);
  if (controller === "player") return true;
  if (controller === "gm" && options?.allowGmNpcPrompt) return true;
  return false;
}

export function enqueuePendingRoll(
  ir: InteractiveRollsState,
  input: {
    id?: string;
    groupId?: string;
    kind: InteractiveRollKind;
    subkind?: string;
    actor: Combatant;
    authorizedController?: "player" | "gm" | "ai";
    dieSides: 20 | 100;
    dieCount?: number;
    bonus: number;
    modifiers: RollModifier[];
    dc?: number;
    dcVisibility?: DcVisibility;
    saveType?: SaveType;
    chancePercent?: number;
    sourceActorId?: string;
    sourceActorName?: string;
    sourceHiddenFromPlayers?: boolean;
    sourceRef?: string;
    title: string;
    narrative: string;
    tooltip?: string;
    nowMs?: number;
    availableAtMs?: number;
    timeoutMs?: number;
    visibility?: RollVisibility;
    blocksTurnProgression?: boolean;
    continuation: RollContinuation;
  },
): PendingRollRequest {
  const seq = ir.nextSeq;
  if (input.continuation.kind !== "hide-ward-will") {
    ir.nextSeq += 1;
    ir.revision += 1;
  }

  const createdAtMs = input.nowMs ?? Date.now();
  const availableAtMs = Math.max(createdAtMs, input.availableAtMs ?? createdAtMs);
  const timeoutMs = input.timeoutMs ?? ir.defaultTimeoutMs;
  const isTimed = ir.timerMode === "timed-10s";
  const deadlineAtMs =
    !isTimed || ir.timerPaused ? null : availableAtMs + timeoutMs;
  const remainingMsWhenPaused =
    isTimed && ir.timerPaused ? timeoutMs : null;

  const controller =
    input.authorizedController ?? resolveRollControllerForCombatant(input.actor, ir);

  const req: PendingRollRequest = {
    id: input.id ?? `roll:${input.kind}:${input.actor.id}:${seq}`,
    ...(input.groupId ? { groupId: input.groupId } : {}),
    ...(ir.encounterId ? { encounterId: ir.encounterId } : {}),
    ...(ir.sessionId ? { sessionId: ir.sessionId } : {}),
    version: 1,
    schemaVersion: INTERACTIVE_ROLL_SCHEMA_VERSION,
    kind: input.kind,
    ...(input.subkind ? { subkind: input.subkind } : {}),
    actorId: input.actor.id,
    actorName: input.actor.name,
    ...(input.actor.miniId ? { actorTokenId: input.actor.miniId } : {}),
    ...(input.actor.portrait ? { actorPortrait: structuredClone(input.actor.portrait) } : {}),
    ...(input.actor.companionMeta ? { isCompanion: true } : {}),
    ...(input.actor.ownerId ? { authorizedOwnerUserId: input.actor.ownerId } : {}),
    authorizedController: controller,
    dieSides: input.dieSides,
    dieCount: input.dieCount ?? 1,
    bonus: input.bonus,
    modifiers: input.modifiers.map((m) => ({ ...m })),
    ...(input.dc !== undefined ? { dc: input.dc } : {}),
    dcVisibility:
      input.dcVisibility ??
      (ir.hideSaveDcFromPlayers &&
      (input.kind === "save" || input.kind === "spell-resistance")
        ? "gm-only"
        : "public"),
    ...(input.saveType ? { saveType: input.saveType } : {}),
    ...(input.chancePercent !== undefined ? { chancePercent: input.chancePercent } : {}),
    ...(input.sourceActorId ? { sourceActorId: input.sourceActorId } : {}),
    ...(input.sourceActorName ? { sourceActorName: input.sourceActorName } : {}),
    ...(input.sourceHiddenFromPlayers ? { sourceHiddenFromPlayers: true } : {}),
    ...(input.sourceRef ? { sourceRef: input.sourceRef } : {}),
    title: input.title,
    narrative: input.narrative,
    ...(input.tooltip ? { tooltip: input.tooltip } : {}),
    createdAtMs,
    availableAtMs,
    deadlineAtMs,
    ...(remainingMsWhenPaused !== null ? { remainingMsWhenPaused } : {}),
    timeoutMs,
    visibility: input.visibility ?? "public",
    blocksTurnProgression: input.blocksTurnProgression ?? true,
    status: "pending",
    continuation: structuredClone(input.continuation),
  };

  ir.pending.push(req);
  return req;
}

export function archiveResolvedRoll(
  ir: InteractiveRollsState,
  req: PendingRollRequest,
): void {
  ir.pending = ir.pending.filter((item) => item.id !== req.id);
  if (req.continuation.kind === "hide-ward-will") {
    ir.hideWardPrivateResolved = [...(ir.hideWardPrivateResolved ?? []).filter(r => r.id !== req.id), req].slice(-MAX_RECENT_RESOLVED_ROLLS);
    return;
  }
  const existingIdx = ir.recentResolved.findIndex((item) => item.id === req.id);
  if (existingIdx >= 0) {
    ir.recentResolved[existingIdx] = req;
  } else {
    ir.recentResolved.push(req);
    if (ir.recentResolved.length > MAX_RECENT_RESOLVED_ROLLS) {
      ir.recentResolved = ir.recentResolved.slice(-MAX_RECENT_RESOLVED_ROLLS);
    }
  }
  ir.revision += 1;
}

export function findRollRequest(
  ir: InteractiveRollsState | undefined,
  rollRequestId: string,
): { request: PendingRollRequest; isPending: boolean } | null {
  if (!ir) return null;
  const pending = ir.pending.find((item) => item.id === rollRequestId);
  if (pending) return { request: pending, isPending: true };
  const resolved = ir.recentResolved.find((item) => item.id === rollRequestId) ??
    ir.hideWardPrivateResolved?.find(item => item.id === rollRequestId);
  if (resolved) return { request: resolved, isPending: false };
  return null;
}

export function findExpiredPendingRollIds(
  ir: InteractiveRollsState | undefined,
  nowMs: number,
): string[] {
  if (!ir?.enabled) return [];
  if (ir.timerPaused || ir.timerMode === "narrative-no-deadline") return [];
  return ir.pending
    .filter(
      (req) =>
        req.status === "pending" &&
        req.deadlineAtMs !== null &&
        nowMs >= req.deadlineAtMs,
    )
    .map((req) => req.id);
}

/**
 * Controles do Mestre para timer de rolagens (pausar, retomar, estender +10s ou alternar modo narrativo).
 */
export function applyGmRollTimerControl(
  ir: InteractiveRollsState,
  control:
    | { action: "pause" }
    | { action: "resume" }
    | { action: "extend"; extraMs?: number }
    | { action: "set-mode"; mode: "timed-10s" | "narrative-no-deadline" },
  nowMs: number,
): void {
  if (control.action === "pause") {
    if (ir.timerPaused) return;
    ir.timerPaused = true;
    for (const req of ir.pending) {
      if (req.status !== "pending") continue;
      if (req.deadlineAtMs !== null) {
        req.remainingMsWhenPaused = Math.max(500, req.deadlineAtMs - nowMs);
        req.deadlineAtMs = null;
      }
    }
    ir.revision += 1;
    return;
  }

  if (control.action === "resume") {
    if (!ir.timerPaused) return;
    ir.timerPaused = false;
    if (ir.timerMode === "timed-10s") {
      for (const req of ir.pending) {
        if (req.status !== "pending") continue;
        const left =
          typeof req.remainingMsWhenPaused === "number" && req.remainingMsWhenPaused > 0
            ? req.remainingMsWhenPaused
            : req.timeoutMs;
        req.deadlineAtMs = nowMs + left;
        req.remainingMsWhenPaused = null;
      }
    }
    ir.revision += 1;
    return;
  }

  if (control.action === "extend") {
    const extraMs = Math.max(1_000, Math.min(120_000, Math.floor(control.extraMs ?? 10_000)));
    for (const req of ir.pending) {
      if (req.status !== "pending") continue;
      if (ir.timerPaused) {
        req.remainingMsWhenPaused = (req.remainingMsWhenPaused ?? req.timeoutMs) + extraMs;
      } else if (ir.timerMode === "timed-10s") {
        const base = req.deadlineAtMs !== null ? Math.max(nowMs, req.deadlineAtMs) : nowMs;
        req.deadlineAtMs = base + extraMs;
      }
    }
    ir.revision += 1;
    return;
  }

  if (control.action === "set-mode") {
    ir.timerMode = control.mode;
    if (control.mode === "narrative-no-deadline") {
      for (const req of ir.pending) {
        if (req.status !== "pending") continue;
        req.deadlineAtMs = null;
        req.remainingMsWhenPaused = null;
      }
    } else if (!ir.timerPaused) {
      for (const req of ir.pending) {
        if (req.status !== "pending") continue;
        if (req.deadlineAtMs === null) {
          req.deadlineAtMs = nowMs + req.timeoutMs;
        }
      }
    }
    ir.revision += 1;
  }
}

/**
 * Ordenação canônica SRD 3.5 de iniciativa:
 * 1. Total decrescente (nunca considerando 20/1 natural como vitória/derrota automática)
 * 2. Bônus de iniciativa decrescente (PHB 3.5 p.136: maior modificador de iniciativa age primeiro)
 * 3. Desempate legítimo do SRD (nova rolagem auditável registrada em `tieBreakerRoll`) quando total e bônus empatam
 * 4. Destreza e ID como último critério determinístico estável se ainda houver igualdade
 */
export function sortInitiativeEntriesSrd(
  entries: InitiativeRollEntry[],
  rng: Rng,
): {
  ordered: InitiativeRollEntry[];
  initiative: { id: string; total: number; dex: number; bonus: number; natural?: number; tieBreakerRoll?: number }[];
} {
  const cloned = entries.map((e) => ({ ...e }));

  // Agrupa empates exatos em (total, bonus) para aplicar desempate auditável SRD (d20 sem re-rolar ninguém fora do empate)
  const tieGroups = new Map<string, InitiativeRollEntry[]>();
  for (const entry of cloned) {
    const key = `${entry.total ?? 0}|${entry.bonus}`;
    const list = tieGroups.get(key) ?? [];
    list.push(entry);
    tieGroups.set(key, list);
  }

  for (const group of tieGroups.values()) {
    if (group.length <= 1) continue;
    // Resolve desempates somente para os empatados que ainda não têm tieBreaker único
    let attempts = 0;
    while (attempts < 8) {
      for (const item of group) {
        if (item.tieBreakerRoll === undefined || attempts > 0) {
          item.tieBreakerRoll = rollDie(rng, 20);
        }
      }
      const distinct = new Set(group.map((g) => g.tieBreakerRoll));
      if (distinct.size === group.length) break;
      attempts += 1;
    }
  }

  cloned.sort((a, b) => {
    const totalDiff = (b.total ?? 0) - (a.total ?? 0);
    if (totalDiff !== 0) return totalDiff;
    const bonusDiff = b.bonus - a.bonus;
    if (bonusDiff !== 0) return bonusDiff;
    const tieDiff = (b.tieBreakerRoll ?? 0) - (a.tieBreakerRoll ?? 0);
    if (tieDiff !== 0) return tieDiff;
    const dexDiff = b.dexScore - a.dexScore;
    if (dexDiff !== 0) return dexDiff;
    return a.combatantId.localeCompare(b.combatantId);
  });

  return {
    ordered: cloned,
    initiative: cloned.map((entry) => ({
      id: entry.combatantId,
      total: entry.total ?? 0,
      dex: entry.dexScore,
      bonus: entry.bonus,
      ...(entry.natural !== undefined ? { natural: entry.natural } : {}),
      ...(entry.tieBreakerRoll !== undefined ? { tieBreakerRoll: entry.tieBreakerRoll } : {}),
    })),
  };
}

export function formatFallbackNoticePt(timeoutMs: number): string {
  const secs = Math.max(1, Math.round(timeoutMs / 1000));
  return `Rolado automaticamente após ${secs}s`;
}

export function buildRollOutcomeSummary(
  req: PendingRollRequest,
  result: CanonicalRollResult,
): string {
  const fallbackSuffix =
    req.resolutionSource === "timeout"
      ? ` (${result.fallbackLabelPt ?? formatFallbackNoticePt(req.timeoutMs)})`
      : req.resolutionSource === "delegated"
        ? " (delegado)"
        : "";
  return `${result.summaryPt}${fallbackSuffix}`;
}
