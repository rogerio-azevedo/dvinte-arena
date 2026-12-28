import { persistentRewardMonsters } from "@/lib/rules/spells/p3b-summoning/state-projection";
import { findSkillLine, summarizeBuild } from "@/lib/game/build-character";
import { mergeProgress, partyXpGain } from "@/lib/game/progression";
import { expirePendingRolls } from "@/lib/rules/combat/engine";
import { createRng, rollD20, rollDice } from "@/lib/rules/dice";
import {
  authorizeRollResolution,
  DEFAULT_INTERACTIVE_ROLL_TIMEOUT_MS,
  formatFallbackNoticePt,
  INTERACTIVE_ROLL_SCHEMA_VERSION,
  projectInteractiveRollsForViewer,
  type InteractiveRollConfig,
  type InteractiveRollsState,
  type PendingRollRequest,
} from "@/lib/rules/interactive-rolls";
import type { CombatState, Position } from "@/lib/rules/types";
import type { SessionVisionState } from "@/lib/rules/vision";
import {
  getActiveStoryCompanionsForParty,
  syncStoryCompanionsFromCombat,
} from "./companions";
import { recordFreshStoryCompanionDeaths } from "./companion-return/evaluator";
import {
  CAMP_SAFETY_BANDS,
  getChapterCampContext,
  getDynamicCampEventById,
  listEligibleDynamicCampEvents,
  QUIET_NIGHT_EVENT,
  type CampBiomeId,
  type CampSafetyTier,
  type DynamicCampChoiceSpec,
  type DynamicCampEventKind,
} from "./dynamic-camp-catalog";
import {applyFreshStoryCombatHook,type StoryFreshCombatHook} from "./companion-poison-ward";
import { buildCampaignChapterCombat, type CampaignEncounterPlan } from "./encounter";
import { journeyStage } from "./journey";
import { hasBlockingPostCombatSecondaryEncounter } from "./post-combat-mimic";
import {
  advanceJourneyGameTime,
  appendLedgerEntry,
  applyCanonicalOutOfCombatDamageToHeroVitals,
  assertPartyCanEnterEncounter,
  canHeroActConsciously,
  consolidateCombatDefeatResources,
  consolidateCombatVictoryResources,
  createInitialJourneyClock,
  createInitialJourneyResources,
  JOURNEY_RESOURCES_VERSION,
  type JourneyClockState,
  type JourneyResourcesState,
} from "./journey-resources";
import {
  applyCompletedJourneyRest,
  applyInterruptedRestElapsedTime,
  computeRestDurationMinutes,
  previewJourneyRest,
  type JourneyRestMode,
  type JourneyRestPlan,
  type JourneyRestPreview,
} from "./rest";
import type { CampaignDifficulty, CampaignSaveV1 } from "./types";
import { getCampaignChapter } from "./valdoria";
import { createCampaignEncounterVision, syncCampaignCombatVision } from "./vision";

export type DynamicCampPhase =
  | "planning"
  | "quiet_resolved"
  | "event_cue"
  | "event_combat"
  | "post_event"
  | "completed_summary";

export interface DynamicCampPlanConfig {
  mode: JourneyRestMode;
  campfireLit: boolean;
  /** IDs dos heróis designados para turnos de vigília (vazio = todos dormem, risco de surpresa). */
  watchHeroIds: string[];
  longTermCareHealerId: string | null;
  includeSpellPreparation: boolean;
  retreatedToSafety: boolean;
}

/**
 * Resultado sorteado UMA única vez no servidor / save local ao confirmar a noite.
 * Em Co-op, `projectCoopStateForPlayer` REMOVE `secretDraw` e `seed` até o momento da revelação.
 */
export interface DynamicCampSecretDraw {
  rollPercent: number; // 1..100
  encounterChancePct: number;
  triggeredEventId: string; // "camp-quiet-night" ou ID de evento noturno
  interruptAfterMinutes: number;
}

export interface DynamicCampWatchCheckResult {
  rolled: boolean;
  heroId?: string;
  heroName?: string;
  skillId?: "listen" | "spot";
  d20?: number;
  bonus?: number;
  total?: number;
  dc?: number;
  detected: boolean;
  summaryPt: string;
}

export interface DynamicCampChoiceResolution {
  choiceId: string;
  heroId: string;
  heroName: string;
  skillId?: string;
  d20?: number;
  bonus?: number;
  total?: number;
  dc?: number;
  success: boolean;
  damageTaken?: number;
  summaryPt: string;
}

export interface DynamicCampNightCheckpoint {
  partySnapshot: CampaignSaveV1["party"];
  partyVitalsSnapshot?: CampaignSaveV1["partyVitals"];
  companionsSnapshot?: CampaignSaveV1["companions"];
  journeyClockSnapshot?: JourneyClockState;
  journeyResourcesSnapshot?: JourneyResourcesState;
  plan: CampaignEncounterPlan;
  partyAlerted: boolean;
  attempt: number;
  savedAt: string;
}

export interface DynamicCampState {
  campInstanceId: string;
  chapterId: string;
  stageId?: string;
  locationLabelPt: string;
  biome: CampBiomeId;
  safetyTier: CampSafetyTier;
  sceneImageUrl: string;
  phase: DynamicCampPhase;
  /** Seed CSPRNG persistido na criação da instância; jamais derivado de campos públicos. */
  seed: number;
  plan: DynamicCampPlanConfig;
  /** Em Co-op, lista de userIds que já confirmaram prontidão para acampar. */
  readyUserIds: string[];
  /** Relógio original do início do descanso para evitar contagem dupla após interrupção. */
  restStartClock?: JourneyClockState | null;
  /** Sorteio oculto autoritativo persistido uma única vez por campInstanceId. */
  secretDraw?: DynamicCampSecretDraw | null;
  /** ID revelado somente após a interrupção/noite ocorrer (nunca antes!). */
  revealedEventId?: string | null;
  revealedEventKind?: DynamicCampEventKind | null;
  interruptAfterMinutes?: number;
  watchCheck?: DynamicCampWatchCheckResult | null;
  choiceResolution?: DynamicCampChoiceResolution | null;
  /** Pedido canônico de rolagem humana pendente para vigília, alternativa ou Cuidados Prolongados. */
  pendingRoll?: PendingRollRequest | null;
  /** Histórico recente de rolagens humanas do acampamento (para feedback/fallback transparente). */
  resolvedRolls?: PendingRollRequest[];
  nightCombat?: CombatState | null;
  nightCombatVision?: SessionVisionState | null;
  nightCheckpoint?: DynamicCampNightCheckpoint | null;
  nightCombatRewardGranted?: boolean;
  nightCombatXpEach?: number;
  restSummaryPt?: string;
  lastFeedbackPt?: string;
}

export interface CampRiskProfile {
  tier: CampSafetyTier;
  tierLabelPt: string;
  bandLabelPt: string;
  chancePct: number;
  qualitativeRiskPt: "Muito baixo" | "Baixo" | "Moderado" | "Alto" | "Muito alto";
  factorsPt: string[];
}

export interface DynamicCampEligibility {
  allowed: boolean;
  reasonIfBlockedPt?: string;
  locationLabelPt?: string;
  biome?: CampBiomeId;
  safetyTier?: CampSafetyTier;
  sceneImageUrl?: string;
  retreatOption?: ReturnType<typeof getChapterCampContext>["retreatOption"];
}

const DIFFICULTY_RISK_DELTA: Record<CampaignDifficulty, number> = {
  explorer: -5,
  adventurer: 0,
  heroic: 5,
  nightmare: 8,
};

const SKILL_LABELS_PT: Record<string, string> = {
  listen: "Ouvir",
  spot: "Observar",
  survival: "Sobrevivência",
  hide: "Esconder-se",
  "move-silently": "Furtividade",
  diplomacy: "Diplomacia",
  bluff: "Blefar",
  "sense-motive": "Sentir Motivação",
  "knowledge-nature": "Conhecimento (Natureza)",
  "knowledge-arcana": "Conhecimento (Arcano)",
  "knowledge-religion": "Conhecimento (Religião)",
  "disable-device": "Operar Mecanismo",
  "handle-animal": "Adestrar Animais",
  heal: "Cura",
  swim: "Natação",
  climb: "Escalar",
  search: "Procurar",
  "escape-artist": "Arte da Fuga",
};

function skillLabelPt(skillId: string): string {
  return SKILL_LABELS_PT[skillId] ?? skillId;
}

function nowIso(timestamp?: string): string {
  return timestamp ?? new Date().toISOString();
}

function deterministicHash(seedStr: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < seedStr.length; i += 1) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h === 0 ? 0x9e3779b9 : h;
}

/**
 * Gera seed de 32 bits não-zero via CSPRNG (`crypto.getRandomValues`),
 * impossível de reconstruir a partir de `campInstanceId`, `revision` ou IDs públicos.
 */
export function generateSecureCampSeed(): number {
  const buf = new Uint32Array(1);
  if (typeof globalThis.crypto?.getRandomValues === "function") {
    globalThis.crypto.getRandomValues(buf);
    const val = buf[0] >>> 0;
    return val === 0 ? 0x9e3779b9 : val;
  }
  throw new Error("CSPRNG indisponível para gerar semente segura do acampamento.");
}

/**
 * Deriva um sub-stream isolado a partir da semente CSPRNG secreta do acampamento (`camp.seed`).
 */
function deriveCampStreamSeed(campSeed: number, salt: string): number {
  let h = (campSeed >>> 0) ^ 0x811c9dc5;
  for (let i = 0; i < salt.length; i += 1) {
    h ^= salt.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h === 0 ? 0x9e3779b9 : h;
}

/**
 * Ordenação determinística Fisher–Yates das alternativas do encontro noturno
 * pela ocorrência persistida (`campInstanceId`), sem vazar resposta correta nem depender do seed secreto.
 */
export function orderDynamicCampChoices(
  choices: readonly DynamicCampChoiceSpec[],
  campInstanceId: string,
): DynamicCampChoiceSpec[] {
  const ordered = [...choices];
  const rng = createRng(deterministicHash(`dcamp-choices:${campInstanceId}`));
  for (let i = ordered.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng.next() * (i + 1));
    [ordered[i], ordered[j]] = [ordered[j]!, ordered[i]!];
  }
  return ordered;
}

/** Retorna verdadeiro quando há qualquer máquina de estados de acampamento dinâmico aberta. */
export function hasActiveDynamicCamp(save: CampaignSaveV1): boolean {
  return Boolean(save.dynamicCamp);
}

/** Retorna verdadeiro quando há combate noturno em andamento ou derrota não liquidada no acampamento. */
export function isDynamicCampCombatBlocking(save: CampaignSaveV1): boolean {
  const camp = save.dynamicCamp;
  if (!camp) return false;
  return (
    camp.phase === "event_combat" ||
    camp.nightCombat?.status === "active" ||
    camp.nightCombat?.status === "party_lost"
  );
}

/**
 * Avalia se o acampamento dinâmico opcional está disponível no ponto atual da jornada:
 * - Permitido após vitórias e entre encontros.
 * - Preserva o Capítulo 5 (`stage.kind === "camp"`) como cena canônica inviolável.
 * - Não permite acampamento durante combate ativo, derrota pendente ou no desfecho final do Cap. 12.
 */
export function getDynamicCampEligibility(save: CampaignSaveV1): DynamicCampEligibility {
  if (save.dynamicCamp) {
    return {
      allowed: true,
      locationLabelPt: save.dynamicCamp.locationLabelPt,
      biome: save.dynamicCamp.biome,
      safetyTier: save.dynamicCamp.safetyTier,
      sceneImageUrl: save.dynamicCamp.sceneImageUrl,
    };
  }
  if (Boolean(save.exploration?.pendingRolls?.some((r) => r.status === "pending") ||
      save.exploration?.pendingTrapRolls?.some((r) => r.status === "pending"))) {
    return { allowed: false, reasonIfBlockedPt: "Resolva as rolagens de exploração pendentes antes de acampar." };
  }
  if (save.phase === "overview" || save.phase === "prologue") {
    return { allowed: false, reasonIfBlockedPt: "Inicie a jornada antes de acampar." };
  }
  if (
    hasBlockingPostCombatSecondaryEncounter(save) ||
    (save.phase === "combat" && save.activeCombat?.status !== "party_won")
  ) {
    return {
      allowed: false,
      reasonIfBlockedPt: "Encerre o combate antes de montar acampamento.",
    };
  }
  const stage = journeyStage(save);
  if (save.phase === "chapter_scene" && stage?.kind === "camp") {
    return {
      allowed: false,
      reasonIfBlockedPt: "Use o acampamento canônico da Ponte dos Exilados já ativo nesta cena.",
    };
  }
  if (
    save.activeChapterId === "ch12-coracao-do-abismo" &&
    (save.phase === "chapter_complete" || stage?.kind === "ending")
  ) {
    return {
      allowed: false,
      reasonIfBlockedPt: "A jornada de Valdória chegou ao desfecho final.",
    };
  }

  const ctx = getChapterCampContext(save.activeChapterId);
  return {
    allowed: true,
    locationLabelPt: ctx.locationLabelPt,
    biome: ctx.biome,
    safetyTier: ctx.safetyTier,
    sceneImageUrl: ctx.sceneImageUrl,
    retreatOption: ctx.retreatOption,
  };
}

/**
 * Calcula o risco qualitativo e a probabilidade real de incidente noturno conforme
 * faixa autoral do plano: seguro 0–10%, selvagem 20–30%, hostil 35–50%.
 */
export function computeCampRiskProfile(
  safetyTier: CampSafetyTier,
  plan: DynamicCampPlanConfig,
  difficulty: CampaignDifficulty = "adventurer",
): CampRiskProfile {
  const band = CAMP_SAFETY_BANDS[safetyTier];
  let chance = band.baseChancePct + DIFFICULTY_RISK_DELTA[difficulty];
  const factorsPt: string[] = [`Local: ${band.labelPt} (${band.bandLabelPt})`];

  if (plan.campfireLit) {
    const fireMod = safetyTier === "safe" ? 3 : 7;
    chance += fireMod;
    factorsPt.push("Fogueira acesa: ilumina o perímetro, mas aumenta visibilidade");
  } else {
    chance -= 5;
    factorsPt.push("Fogueira apagada: mais discreto, menos visão no breu");
  }

  if (plan.watchHeroIds.length === 0) {
    chance += 6;
    factorsPt.push("Sem vigia: risco de surpresa se houver aproximação");
  } else {
    factorsPt.push(
      `Vigília ativa (${plan.watchHeroIds.length} ${plan.watchHeroIds.length === 1 ? "sentinela" : "sentinelas"}): testes de Ouvir/Observar contra aproximação`,
    );
  }

  if (plan.mode === "bed-rest-24h") {
    chance += 8;
    factorsPt.push("Repouso de 24h: maior exposição no mesmo local");
  }

  const clamped = Math.max(0, Math.min(75, Math.round(chance)));
  const qualitativeRiskPt: CampRiskProfile["qualitativeRiskPt"] =
    clamped <= 10
      ? "Muito baixo"
      : clamped <= 22
        ? "Baixo"
        : clamped <= 35
          ? "Moderado"
          : clamped <= 50
            ? "Alto"
            : "Muito alto";

  return {
    tier: safetyTier,
    tierLabelPt: band.labelPt,
    bandLabelPt: band.bandLabelPt,
    chancePct: clamped,
    qualitativeRiskPt,
    factorsPt,
  };
}

function toJourneyRestPlan(
  camp: DynamicCampState,
  overrides?: Partial<JourneyRestPlan>,
): JourneyRestPlan {
  return {
    mode: camp.plan.mode,
    watchShiftCount: camp.plan.watchHeroIds.length,
    watchShiftHours: 2,
    watchHeroIds: [...camp.plan.watchHeroIds],
    longTermCareHealerId: camp.plan.longTermCareHealerId,
    includeSpellPreparation: camp.plan.includeSpellPreparation,
    ledgerKey: `camp:${camp.campInstanceId}:rest`,
    ...(camp.interruptAfterMinutes && camp.interruptAfterMinutes > 0
      ? { alreadyElapsedRestMinutes: camp.interruptAfterMinutes }
      : {}),
    ...(camp.restStartClock ? { restStartClock: camp.restStartClock } : {}),
    ...overrides,
  };
}

export function previewDynamicCampRest(save: CampaignSaveV1): JourneyRestPreview | null {
  if (!save.dynamicCamp) return null;
  return previewJourneyRest(save, toJourneyRestPlan(save.dynamicCamp));
}

function consciousPartyHeroIds(save: CampaignSaveV1): Set<string> {
  const ids = new Set<string>();
  for (const hero of save.party) {
    if (canHeroActConsciously(hero, save.partyVitals?.[hero.id])) {
      ids.add(hero.id);
    }
  }
  return ids;
}

function defaultWatchHeroIds(save: CampaignSaveV1): string[] {
  const conscious = save.party
    .filter((hero) => canHeroActConsciously(hero, save.partyVitals?.[hero.id]))
    .map((h) => h.id);
  return conscious.slice(0, Math.min(2, conscious.length));
}

function buildDynamicCampPendingRoll(input: {
  camp: DynamicCampState;
  hero: CampaignSaveV1["party"][number];
  checkKind: "watch" | "choice" | "long-term-care";
  skillId: string;
  bonus: number;
  dc: number;
  dcVisibility: "public" | "hidden";
  choiceId?: string;
  alertBonus?: number;
  forResumeRest?: boolean;
  title: string;
  narrative: string;
  config: InteractiveRollConfig;
}): PendingRollRequest {
  const nowMs = input.config.nowMs ?? Date.now();
  const availableAtMs = Math.max(nowMs, input.config.availableAtMs ?? nowMs);
  const timeoutMs = Math.max(
    1_000,
    Math.floor(input.config.defaultTimeoutMs ?? DEFAULT_INTERACTIVE_ROLL_TIMEOUT_MS),
  );
  const isTimed = (input.config.timerMode ?? "timed-10s") === "timed-10s";
  const seq = (input.camp.resolvedRolls?.length ?? 0) + 1;
  const modifiers = [
    { label: skillLabelPt(input.skillId), value: input.bonus - (input.alertBonus ?? 0) },
    ...(input.alertBonus && input.alertBonus !== 0
      ? [{ label: "Vigília em alerta", value: input.alertBonus }]
      : []),
  ];

  return {
    id: `dcamp-roll:${input.camp.campInstanceId}:${input.checkKind}:${input.hero.id}:${seq}`,
    version: 1,
    schemaVersion: INTERACTIVE_ROLL_SCHEMA_VERSION,
    kind: "skill",
    subkind: input.skillId,
    actorId: input.hero.id,
    actorName: input.hero.name,
    actorTokenId: input.hero.tokenId,
    ...(input.hero.portrait ? { actorPortrait: structuredClone(input.hero.portrait) } : {}),
    ...(input.hero.ownerId ? { authorizedOwnerUserId: input.hero.ownerId } : {}),
    authorizedController: "player",
    dieSides: 20,
    dieCount: 1,
    bonus: input.bonus,
    modifiers,
    dc: input.dc,
    dcVisibility: input.dcVisibility,
    title: input.title,
    narrative: input.narrative,
    createdAtMs: nowMs,
    availableAtMs,
    deadlineAtMs: isTimed ? availableAtMs + timeoutMs : null,
    remainingMsWhenPaused: null,
    timeoutMs,
    visibility: "public",
    blocksTurnProgression: true,
    status: "pending",
    continuation: {
      kind: "dynamic-camp-check",
      checkKind: input.checkKind,
      campInstanceId: input.camp.campInstanceId,
      heroId: input.hero.id,
      skillId: input.skillId,
      dc: input.dc,
      ...(input.choiceId ? { choiceId: input.choiceId } : {}),
      ...(input.alertBonus ? { alertBonus: input.alertBonus } : {}),
      ...(input.forResumeRest ? { forResumeRest: true } : {}),
    },
  };
}

/**
 * Abre a fase de planejamento do acampamento dinâmico opcional sem alterar o estágio
 * canônico do capítulo nem apagar checkpoints da história.
 * Gera `seed` via CSPRNG e persiste na mesma transação.
 */
export function openDynamicCamp(
  save: CampaignSaveV1,
  timestamp?: string,
  options?: { proposerUserId?: string; seedOverride?: number },
): CampaignSaveV1 {
  const elig = getDynamicCampEligibility(save);
  if (!elig.allowed) {
    throw new Error(elig.reasonIfBlockedPt ?? "Acampamento indisponível neste momento.");
  }
  if (save.dynamicCamp) return save;

  const ts = nowIso(timestamp);
  const stage = journeyStage(save);
  const clock = save.journeyClock ?? createInitialJourneyClock();
  const resources = save.journeyResources ?? createInitialJourneyResources();
  const campSeq = resources.actionSeq + 1;
  const campInstanceId = `dcamp-${save.activeChapterId}-${stage?.id ?? save.phase}-${clock.elapsedSeconds}-${campSeq}`;
  const seed =
    typeof options?.seedOverride === "number" &&
    Number.isFinite(options.seedOverride) &&
    options.seedOverride !== 0
      ? options.seedOverride >>> 0
      : generateSecureCampSeed();

  const camp: DynamicCampState = {
    campInstanceId,
    chapterId: save.activeChapterId,
    ...(stage ? { stageId: stage.id } : {}),
    locationLabelPt: elig.locationLabelPt!,
    biome: elig.biome!,
    safetyTier: elig.safetyTier!,
    sceneImageUrl: elig.sceneImageUrl!,
    phase: "planning",
    seed,
    plan: {
      mode: "night-8h",
      campfireLit: true,
      watchHeroIds: defaultWatchHeroIds(save),
      longTermCareHealerId: null,
      includeSpellPreparation: true,
      retreatedToSafety: false,
    },
    readyUserIds: options?.proposerUserId ? [options.proposerUserId] : [],
    restStartClock: null,
    secretDraw: null,
    revealedEventId: null,
    revealedEventKind: null,
    watchCheck: null,
    choiceResolution: null,
    pendingRoll: null,
    resolvedRolls: [],
    nightCombat: null,
    nightCombatVision: null,
    nightCheckpoint: null,
  };

  return {
    ...save,
    journeyResourcesVersion: save.journeyResourcesVersion ?? JOURNEY_RESOURCES_VERSION,
    journeyClock: clock,
    journeyResources: resources,
    dynamicCamp: camp,
    revision: save.revision + 1,
    updatedAt: ts,
  };
}

/**
 * Atualiza opções do plano de acampamento (modo 8h/24h, fogueira, vigias, Cuidados Prolongados,
 * ou recuo a local mais seguro próximo pagando tempo de deslocamento).
 * Rejeita/filtra automaticamente heróis mortos, inconscientes ou incapacitados da vigília e dos cuidados,
 * e impede acumular simultaneamente vigília + Cuidados Prolongados no mesmo herói.
 */
export function updateDynamicCampPlan(
  save: CampaignSaveV1,
  patch: Partial<DynamicCampPlanConfig>,
  timestamp?: string,
): CampaignSaveV1 {
  const camp = save.dynamicCamp;
  if (!camp || camp.phase !== "planning" || camp.pendingRoll) return save;
  const ts = nowIso(timestamp);

  let nextSave = save;
  let nextBiome = camp.biome;
  let nextTier = camp.safetyTier;
  let nextLabel = camp.locationLabelPt;
  let nextImg = camp.sceneImageUrl;
  let retreated = camp.plan.retreatedToSafety;

  if (patch.retreatedToSafety === true && !camp.plan.retreatedToSafety) {
    const ctx = getChapterCampContext(camp.chapterId);
    if (ctx.retreatOption) {
      nextBiome = ctx.retreatOption.biome;
      nextTier = ctx.retreatOption.safetyTier;
      nextLabel = ctx.retreatOption.labelPt.replace(/\s*\(\d+\s*min\)\s*$/, "");
      nextImg = ctx.retreatOption.sceneImageUrl;
      retreated = true;
      nextSave = advanceJourneyGameTime(
        save,
        ctx.retreatOption.travelMinutes * 60,
        ts,
        {
          ledgerKey: `camp:${camp.campInstanceId}:retreat`,
          ledgerKind: "travel",
          summaryPt: `Grupo recuou até ${nextLabel} (+${ctx.retreatOption.travelMinutes} min, sem perder progresso da missão).`,
        },
      );
    }
  }

  // Valida consciência APÓS eventual passagem de tempo do recuo (efeitos podem expirar no deslocamento!)
  const consciousIds = consciousPartyHeroIds(nextSave);
  const rawHealer =
    patch.longTermCareHealerId !== undefined
      ? patch.longTermCareHealerId
      : camp.plan.longTermCareHealerId;
  const nextHealer = rawHealer && consciousIds.has(rawHealer) ? rawHealer : null;

  const rawWatch =
    patch.watchHeroIds !== undefined ? patch.watchHeroIds : camp.plan.watchHeroIds;
  // Curandeiro prestando Cuidados Prolongados durante a noite não pode simultaneamente ficar de vigília
  const nextWatch = [
    ...new Set(
      rawWatch.filter((id) => consciousIds.has(id) && id !== nextHealer),
    ),
  ];

  const nextCamp: DynamicCampState = {
    ...camp,
    biome: nextBiome,
    safetyTier: nextTier,
    locationLabelPt: nextLabel,
    sceneImageUrl: nextImg,
    plan: {
      mode: patch.mode ?? camp.plan.mode,
      campfireLit: patch.campfireLit ?? camp.plan.campfireLit,
      watchHeroIds: nextWatch,
      longTermCareHealerId: nextHealer,
      includeSpellPreparation: patch.includeSpellPreparation ?? camp.plan.includeSpellPreparation,
      retreatedToSafety: retreated,
    },
    // Mudança de plano exige nova confirmação de prontidão no Co-op
    readyUserIds: [],
  };

  return {
    ...nextSave,
    dynamicCamp: nextCamp,
    revision: nextSave.revision + 1,
    updatedAt: ts,
  };
}

/** Marca ou desmarca prontidão de um jogador no Co-op para iniciar o acampamento. */
export function setDynamicCampPlayerReady(
  save: CampaignSaveV1,
  userId: string,
  ready: boolean,
  timestamp?: string,
): CampaignSaveV1 {
  const camp = save.dynamicCamp;
  if (!camp || camp.phase !== "planning" || camp.pendingRoll) return save;
  const has = camp.readyUserIds.includes(userId);
  if (ready === has) return save;
  const readyUserIds = ready
    ? [...camp.readyUserIds, userId]
    : camp.readyUserIds.filter((id) => id !== userId);
  return {
    ...save,
    dynamicCamp: { ...camp, readyUserIds },
    revision: save.revision + 1,
    updatedAt: nowIso(timestamp),
  };
}

function drawNightEvent(
  save: CampaignSaveV1,
  camp: DynamicCampState,
  forcedEventId?: string,
): DynamicCampSecretDraw {
  const risk = computeCampRiskProfile(
    camp.safetyTier,
    camp.plan,
    save.settings?.difficulty ?? "adventurer",
  );
  const rng = createRng(deriveCampStreamSeed(camp.seed, "night-event-draw"));
  const rollPercent = Math.floor(rng.next() * 100) + 1;
  const avgLevel = Math.max(
    1,
    Math.round(save.party.reduce((sum, h) => sum + h.level, 0) / Math.max(1, save.party.length)),
  );
  const { totalMinutes } = computeRestDurationMinutes(toJourneyRestPlan(camp));
  const minInterrupt = 90;
  const maxInterrupt = Math.max(minInterrupt + 60, Math.min(totalMinutes - 60, 360));
  const interruptAfterMinutes =
    minInterrupt + Math.floor(rng.next() * Math.max(1, maxInterrupt - minInterrupt));

  if (forcedEventId) {
    const validForced = getDynamicCampEventById(forcedEventId);
    if (validForced) {
      return {
        rollPercent: validForced.kind === "quiet" ? 100 : 1,
        encounterChancePct: risk.chancePct,
        triggeredEventId: validForced.id,
        interruptAfterMinutes: validForced.kind === "quiet" ? 0 : interruptAfterMinutes,
      };
    }
  }

  if (rollPercent > risk.chancePct) {
    return {
      rollPercent,
      encounterChancePct: risk.chancePct,
      triggeredEventId: QUIET_NIGHT_EVENT.id,
      interruptAfterMinutes: 0,
    };
  }

  const eligible = listEligibleDynamicCampEvents(camp.biome, avgLevel);
  if (eligible.length === 0) {
    return {
      rollPercent,
      encounterChancePct: risk.chancePct,
      triggeredEventId: QUIET_NIGHT_EVENT.id,
      interruptAfterMinutes: 0,
    };
  }

  const totalWeight = eligible.reduce((sum, ev) => sum + ev.weight, 0);
  let ticket = rng.next() * totalWeight;
  let chosen = eligible[0]!;
  for (const ev of eligible) {
    ticket -= ev.weight;
    if (ticket <= 0) {
      chosen = ev;
      break;
    }
  }

  return {
    rollPercent,
    encounterChancePct: risk.chancePct,
    triggeredEventId: chosen.id,
    interruptAfterMinutes,
  };
}

/**
 * Confirma o acampamento e realiza o sorteio único autoritativo da noite.
 * - Se noite tranquila (`camp-quiet-night`):
 *   - Com `interactiveRolls.enabled` e curandeiro consciente de Cuidados Prolongados,
 *     enfileira a rolagem humana de Cura CD 15 (`pendingRoll`) sem auto-rolar silenciosamente.
 *   - Caso contrário, efetiva o descanso D&D 3.5 completo imediatamente.
 * - Se houver incidente noturno, avança o relógio apenas até a hora da interrupção (SEM cura/recarga
 *   prematura!), revalida vigias conscientes após a passagem do tempo e apresenta o sinal.
 * - Estritamente idempotente: se já saiu de `"planning"` ou já tem `pendingRoll`, retorna `save` intacto.
 */
export function confirmDynamicCampNight(
  save: CampaignSaveV1,
  timestamp?: string,
  options?: { forcedEventId?: string; interactiveRolls?: InteractiveRollConfig },
): CampaignSaveV1 {
  const camp = save.dynamicCamp;
  if (!camp || camp.phase !== "planning" || camp.pendingRoll) return save;
  const ts = nowIso(timestamp);

  // Revalida vigias e curandeiro conscientes no instante da confirmação
  const preConscious = consciousPartyHeroIds(save);
  const sanitizedHealer =
    camp.plan.longTermCareHealerId && preConscious.has(camp.plan.longTermCareHealerId)
      ? camp.plan.longTermCareHealerId
      : null;
  const sanitizedWatch = camp.plan.watchHeroIds.filter(
    (id) => preConscious.has(id) && id !== sanitizedHealer,
  );
  const restStartClock = structuredClone(save.journeyClock ?? createInitialJourneyClock());
  const normalizedCamp: DynamicCampState = {
    ...camp,
    restStartClock,
    plan: {
      ...camp.plan,
      watchHeroIds: sanitizedWatch,
      longTermCareHealerId: sanitizedHealer,
    },
  };

  // Sorteio único persistido por campInstanceId — nunca rerrola
  const draw = normalizedCamp.secretDraw ?? drawNightEvent(save, normalizedCamp, options?.forcedEventId);
  const eventSpec = getDynamicCampEventById(draw.triggeredEventId) ?? QUIET_NIGHT_EVENT;

  if (eventSpec.kind === "quiet") {
    if (options?.interactiveRolls?.enabled && sanitizedHealer) {
      const healerHero = save.party.find((h) => h.id === sanitizedHealer);
      if (healerHero && canHeroActConsciously(healerHero, save.partyVitals?.[healerHero.id])) {
        const healBonus = findSkillLine(summarizeBuild(healerHero).skills, "heal")?.total ?? 0;
        const pendingRoll = buildDynamicCampPendingRoll({
          camp: normalizedCamp,
          hero: healerHero,
          checkKind: "long-term-care",
          skillId: "heal",
          bonus: healBonus,
          dc: 15,
          dcVisibility: "public",
          forResumeRest: false,
          title: `Cuidados Prolongados · ${healerHero.name}`,
          narrative: `Role Cura (CD 15) para dobrar a recuperação natural dos aliados durante o repouso.`,
          config: options.interactiveRolls,
        });
        return {
          ...save,
          dynamicCamp: {
            ...normalizedCamp,
            secretDraw: draw,
            pendingRoll,
            lastFeedbackPt: `Aguardando teste de Cura de ${healerHero.name} para concluir os Cuidados Prolongados.`,
          },
          revision: save.revision + 1,
          updatedAt: ts,
        };
      }
    }

    const restResult = applyCompletedJourneyRest(save, toJourneyRestPlan(normalizedCamp), ts);
    return {
      ...restResult.save,
      dynamicCamp: {
        ...normalizedCamp,
        phase: "quiet_resolved",
        secretDraw: draw,
        revealedEventId: QUIET_NIGHT_EVENT.id,
        revealedEventKind: "quiet",
        interruptAfterMinutes: 0,
        pendingRoll: null,
        restSummaryPt: restResult.summaryPt,
        lastFeedbackPt: QUIET_NIGHT_EVENT.signalPromptPt,
      },
      revision: restResult.save.revision + 1,
      updatedAt: ts,
    };
  }

  // Interrupção noturna: avança somente o tempo decorrido até o incidente, SEM benefício prematuro!
  const interruptedSave = applyInterruptedRestElapsedTime(
    save,
    draw.interruptAfterMinutes,
    `camp:${normalizedCamp.campInstanceId}:interrupt`,
    ts,
  );

  // Revalida consciência DOS VIGIAS após o tempo avançar até a interrupção (buffs de PV podem ter expirado!)
  const postInterruptConscious = consciousPartyHeroIds(interruptedSave);
  const activeWatchersAfterInterrupt = sanitizedWatch.filter((id) => postInterruptConscious.has(id));
  const activeHealerAfterInterrupt =
    sanitizedHealer && postInterruptConscious.has(sanitizedHealer) ? sanitizedHealer : null;

  const noWatch = activeWatchersAfterInterrupt.length === 0;
  const autoAmbushWatch: DynamicCampWatchCheckResult | null =
    eventSpec.kind === "threat" && noWatch
      ? {
          rolled: false,
          detected: false,
          summaryPt:
            "Nenhum vigia consciente estava de prontidão; o acampamento foi surpreendido!",
        }
      : null;

  return {
    ...interruptedSave,
    dynamicCamp: {
      ...normalizedCamp,
      plan: {
        ...normalizedCamp.plan,
        watchHeroIds: activeWatchersAfterInterrupt,
        longTermCareHealerId: activeHealerAfterInterrupt,
      },
      phase: "event_cue",
      secretDraw: draw,
      revealedEventId: eventSpec.id,
      revealedEventKind: eventSpec.kind,
      interruptAfterMinutes: draw.interruptAfterMinutes,
      watchCheck: autoAmbushWatch,
      pendingRoll: null,
      lastFeedbackPt: eventSpec.signalPromptPt,
    },
    revision: interruptedSave.revision + 1,
    updatedAt: ts,
  };
}

function finalizeDynamicCampWatchCheck(
  save: CampaignSaveV1,
  camp: DynamicCampState,
  hero: CampaignSaveV1["party"][number],
  skillId: "listen" | "spot",
  dc: number,
  bonus: number,
  d20: number,
  timestamp: string,
  resolvedReq?: PendingRollRequest,
): CampaignSaveV1 {
  const total = d20 + bonus;
  const detected = total >= dc;
  const skillLabel = skillLabelPt(skillId);
  const sign = bonus >= 0 ? `+${bonus}` : `−${Math.abs(bonus)}`;
  const fallbackNote = resolvedReq?.result?.fallbackLabelPt
    ? ` (${resolvedReq.result.fallbackLabelPt})`
    : "";

  const watchCheck: DynamicCampWatchCheckResult = {
    rolled: true,
    heroId: hero.id,
    heroName: hero.name,
    skillId,
    d20,
    bonus,
    total,
    dc,
    detected,
    summaryPt: detected
      ? `${hero.name} (${skillLabel}: d20 ${d20} ${sign} = ${total} vs CD ${dc})${fallbackNote} percebe a aproximação a tempo e desperta o grupo em alerta!`
      : `${hero.name} (${skillLabel}: d20 ${d20} ${sign} = ${total} vs CD ${dc})${fallbackNote} só nota o movimento quando o perigo já está sobre o perímetro.`,
  };

  return {
    ...save,
    dynamicCamp: {
      ...camp,
      watchCheck,
      pendingRoll: null,
      ...(resolvedReq
        ? { resolvedRolls: [...(camp.resolvedRolls ?? []), resolvedReq].slice(-12) }
        : {}),
      lastFeedbackPt: watchCheck.summaryPt,
    },
    revision: save.revision + 1,
    updatedAt: timestamp,
  };
}

/**
 * Executa ou solicita (quando `interactiveRolls.enabled`) o teste de Ouvir/Observar
 * de um vigia vivo e consciente contra a furtividade do evento noturno.
 */
export function resolveDynamicCampWatchCheck(
  save: CampaignSaveV1,
  input: {
    heroId: string;
    skillId: "listen" | "spot";
    d20Override?: number;
    interactiveRolls?: InteractiveRollConfig;
  },
  timestamp?: string,
): CampaignSaveV1 {
  const camp = save.dynamicCamp;
  if (!camp || camp.phase !== "event_cue" || !camp.revealedEventId) return save;
  if (camp.watchCheck?.rolled || camp.pendingRoll) return save;

  const hero = save.party.find((h) => h.id === input.heroId);
  const spec = getDynamicCampEventById(camp.revealedEventId);
  if (!hero || !spec) {
    throw new Error("Herói ou evento noturno inválido para teste de vigília.");
  }
  if (!canHeroActConsciously(hero, save.partyVitals?.[hero.id])) {
    throw new Error(`${hero.name} não está consciente e não pode realizar vigília.`);
  }
  if (!camp.plan.watchHeroIds.includes(hero.id)) {
    throw new Error("Apenas heróis conscientes designados para a vigília podem testar Percepção.");
  }

  const ts = nowIso(timestamp);
  const dc = spec.watchStealthDc ?? 12;
  const bonus = findSkillLine(summarizeBuild(hero).skills, input.skillId)?.total ?? 0;

  if (input.interactiveRolls?.enabled && typeof input.d20Override !== "number") {
    const skillLabel = skillLabelPt(input.skillId);
    const pendingRoll = buildDynamicCampPendingRoll({
      camp,
      hero,
      checkKind: "watch",
      skillId: input.skillId,
      bonus,
      dc,
      dcVisibility: "hidden",
      title: `Vigília (${skillLabel}) · ${hero.name}`,
      narrative: `Role ${skillLabel} para tentar detectar a aproximação noturna antes que alcance o acampamento.`,
      config: input.interactiveRolls,
    });
    return {
      ...save,
      dynamicCamp: {
        ...camp,
        pendingRoll,
        lastFeedbackPt: `Aguardando rolagem de ${skillLabel} de ${hero.name}.`,
      },
      revision: save.revision + 1,
      updatedAt: ts,
    };
  }

  const rng = createRng(
    deriveCampStreamSeed(camp.seed, `watch:${hero.id}:${input.skillId}`),
  );
  const d20 =
    typeof input.d20Override === "number"
      ? Math.max(1, Math.min(20, Math.floor(input.d20Override)))
      : rollD20(rng);

  return finalizeDynamicCampWatchCheck(save, camp, hero, input.skillId, dc, bonus, d20, ts);
}

function startDynamicCampNightCombatInternal(
  save: CampaignSaveV1,
  camp: DynamicCampState,
  retry: boolean,
  timestamp: string,
  interactiveRolls?: InteractiveRollConfig,
): CampaignSaveV1 {
  const eventSpec = camp.revealedEventId ? getDynamicCampEventById(camp.revealedEventId) : undefined;
  const chapter = getCampaignChapter(camp.chapterId);
  if (!eventSpec?.combatEncounter || !chapter) {
    throw new Error("Este evento noturno não possui encontro tático.");
  }

  const party =
    retry && camp.nightCheckpoint
      ? structuredClone(camp.nightCheckpoint.partySnapshot)
      : structuredClone(save.party);
  const partyVitals =
    retry && camp.nightCheckpoint
      ? structuredClone(camp.nightCheckpoint.partyVitalsSnapshot)
      : save.partyVitals
        ? structuredClone(save.partyVitals)
        : undefined;
  const companions =
    retry && camp.nightCheckpoint
      ? structuredClone(camp.nightCheckpoint.companionsSnapshot)
      : save.companions
        ? structuredClone(save.companions)
        : undefined;
  const journeyClock =
    retry && camp.nightCheckpoint?.journeyClockSnapshot
      ? structuredClone(camp.nightCheckpoint.journeyClockSnapshot)
      : save.journeyClock
        ? structuredClone(save.journeyClock)
        : undefined;
  const journeyResources =
    retry && camp.nightCheckpoint?.journeyResourcesSnapshot
      ? structuredClone(camp.nightCheckpoint.journeyResourcesSnapshot)
      : save.journeyResources
        ? structuredClone(save.journeyResources)
        : undefined;

  const readiness = assertPartyCanEnterEncounter(party, partyVitals);
  if (!readiness.ok) {
    throw new Error(readiness.reason);
  }

  const partyAlerted = retry
    ? Boolean(camp.nightCheckpoint?.partyAlerted)
    : Boolean(camp.watchCheck?.detected);
  const attempt = retry ? (camp.nightCheckpoint?.attempt ?? 1) + 1 : 1;

  const partyPositionsOverride: Record<string, { position: Position; facing: number; prone?: boolean }> = {};
  party.forEach((hero, idx) => {
    const pos = eventSpec.combatEncounter!.partySpawns[idx % eventSpec.combatEncounter!.partySpawns.length]!;
    const isWatcher =
      camp.plan.watchHeroIds.includes(hero.id) &&
      canHeroActConsciously(hero, partyVitals?.[hero.id]);
    partyPositionsOverride[hero.id] = {
      position: { ...pos },
      facing: 90,
      // Quem estava dormindo e não foi alertado começa Caído (SRD 3.5)
      prone: !partyAlerted && !isWatcher,
    };
  });

  const { combat, plan } = buildCampaignChapterCombat({
    chapter,
    party,
    partyVitals,
    journeyResourcesVersion: save.journeyResourcesVersion ?? JOURNEY_RESOURCES_VERSION,
    companions: getActiveStoryCompanionsForParty(companions, party),
    attempt,
    encounter: eventSpec.combatEncounter,
    settings: save.settings,
    planOverride: retry ? camp.nightCheckpoint?.plan : undefined,
    partyPositionsOverride,
    interactiveRolls,
  });

  // Ajusta estado da fogueira no vision config conforme plano escolhido
  let nightVision = createCampaignEncounterVision(eventSpec.combatEncounter, combat);
  if (nightVision && !camp.plan.campfireLit) {
    nightVision =
      syncCampaignCombatVision(
        {
          ...nightVision,
          lightSources: nightVision.lightSources.map((src) =>
            src.kind === "campfire" ? { ...src, active: false } : src,
          ),
        },
        combat,
      ) ?? nightVision;
  }

  const checkpoint: DynamicCampNightCheckpoint = {
    partySnapshot: structuredClone(party),
    ...(partyVitals ? { partyVitalsSnapshot: structuredClone(partyVitals) } : {}),
    ...(companions ? { companionsSnapshot: structuredClone(companions) } : {}),
    ...(journeyClock ? { journeyClockSnapshot: structuredClone(journeyClock) } : {}),
    ...(journeyResources ? { journeyResourcesSnapshot: structuredClone(journeyResources) } : {}),
    plan,
    partyAlerted,
    attempt,
    savedAt: timestamp,
  };

  return {
    ...save,
    party,
    ...(partyVitals ? { partyVitals } : {}),
    ...(companions !== undefined ? { companions } : {}),
    ...(journeyClock ? { journeyClock } : {}),
    ...(journeyResources ? { journeyResources } : {}),
    dynamicCamp: {
      ...camp,
      phase: "event_combat",
      pendingRoll: null,
      nightCombat: combat,
      nightCombatVision: nightVision,
      nightCheckpoint: checkpoint,
      lastFeedbackPt: partyAlerted
        ? "Grupo em alerta: combate noturno iniciado!"
        : "Ataque noturno de surpresa: heróis adormecidos começam caídos!",
    },
    revision: save.revision + 1,
    updatedAt: timestamp,
  };
}

function finalizeDynamicCampChoiceSkill(input: {
  save: CampaignSaveV1;
  camp: DynamicCampState;
  spec: NonNullable<ReturnType<typeof getDynamicCampEventById>>;
  choice: DynamicCampChoiceSpec;
  hero: CampaignSaveV1["party"][number];
  d20: number;
  totalBonus: number;
  timestamp: string;
  interactiveRolls?: InteractiveRollConfig;
  resolvedReq?: PendingRollRequest;
}): CampaignSaveV1 {
  const { save, camp, spec, choice, hero, d20, totalBonus, timestamp, interactiveRolls, resolvedReq } =
    input;
  let nextSave = save;
  if (choice.extraDelayMinutes && choice.extraDelayMinutes > 0) {
    nextSave = advanceJourneyGameTime(
      nextSave,
      choice.extraDelayMinutes * 60,
      timestamp,
      {
        ledgerKey: `camp:${camp.campInstanceId}:choice-delay:${choice.id}`,
        ledgerKind: "camp-settle",
        summaryPt: `${spec.titlePt}: ${choice.labelPt} (+${choice.extraDelayMinutes} min).`,
      },
    );
  }

  const dc = choice.baseDc!;
  const total = d20 + totalBonus;
  const success = total >= dc;
  const dmgRng = createRng(
    deriveCampStreamSeed(camp.seed, `choice-damage:${choice.id}:${hero.id}`),
  );

  let damageTaken = 0;
  if (!success && choice.hazardFailDamageDice) {
    const rawDamage = Math.max(1, rollDice(dmgRng, choice.hazardFailDamageDice).total);
    const dmgRes = applyCanonicalOutOfCombatDamageToHeroVitals(
      hero,
      nextSave.partyVitals?.[hero.id],
      rawDamage,
      timestamp,
      { journeyResourcesVersion: nextSave.journeyResourcesVersion ?? JOURNEY_RESOURCES_VERSION },
    );
    damageTaken = dmgRes.damageApplied;
    nextSave = {
      ...nextSave,
      partyVitals: {
        ...(nextSave.partyVitals ?? {}),
        [hero.id]: dmgRes.vitals,
      },
    };
  }

  const sign = totalBonus >= 0 ? `+${totalBonus}` : `−${Math.abs(totalBonus)}`;
  const fallbackNote = resolvedReq?.result?.fallbackLabelPt
    ? ` (${resolvedReq.result.fallbackLabelPt})`
    : "";
  const resolution: DynamicCampChoiceResolution = {
    choiceId: choice.id,
    heroId: hero.id,
    heroName: hero.name,
    skillId: choice.skillId,
    d20,
    bonus: totalBonus,
    total,
    dc,
    success,
    ...(damageTaken > 0 ? { damageTaken } : {}),
    summaryPt: `${hero.name} (d20 ${d20} ${sign} = ${total} vs CD ${dc})${fallbackNote}: ${
      success ? choice.successTextPt : choice.failureTextPt
    }${damageTaken > 0 ? ` (−${damageTaken} PV).` : ""}`,
  };

  const nextResolvedRolls = resolvedReq
    ? [...(camp.resolvedRolls ?? []), resolvedReq].slice(-12)
    : camp.resolvedRolls;

  if (!success && choice.escalateToCombatOnFail && spec.combatEncounter) {
    const withRes: CampaignSaveV1 = {
      ...nextSave,
      dynamicCamp: {
        ...camp,
        pendingRoll: null,
        ...(nextResolvedRolls ? { resolvedRolls: nextResolvedRolls } : {}),
        choiceResolution: resolution,
      },
    };
    return startDynamicCampNightCombatInternal(
      withRes,
      withRes.dynamicCamp!,
      false,
      timestamp,
      interactiveRolls,
    );
  }

  const baseRes = nextSave.journeyResources ?? createInitialJourneyResources();
  const nextResources = appendLedgerEntry(baseRes, {
    key: `camp:${camp.campInstanceId}:resolved`,
    atSeconds: (nextSave.journeyClock ?? createInitialJourneyClock()).elapsedSeconds,
    kind: "camp-settle",
    summaryPt: `${spec.titlePt}: ${resolution.summaryPt}`,
  });

  return {
    ...nextSave,
    journeyResources: nextResources,
    dynamicCamp: {
      ...camp,
      phase: "post_event",
      pendingRoll: null,
      ...(nextResolvedRolls ? { resolvedRolls: nextResolvedRolls } : {}),
      choiceResolution: resolution,
      lastFeedbackPt: resolution.summaryPt,
    },
    revision: nextSave.revision + 1,
    updatedAt: timestamp,
  };
}

/**
 * Resolve ou solicita (quando `interactiveRolls.enabled` em teste de perícia) a decisão do grupo
 * diante de um evento noturno. Exige herói vivo e consciente; rejeita cadáveres e inconscientes.
 */
export function resolveDynamicCampChoice(
  save: CampaignSaveV1,
  input: {
    choiceId: string;
    heroId: string;
    d20Override?: number;
    interactiveRolls?: InteractiveRollConfig;
  },
  timestamp?: string,
): CampaignSaveV1 {
  const camp = save.dynamicCamp;
  if (!camp || camp.phase !== "event_cue" || !camp.revealedEventId) return save;
  if (camp.pendingRoll) {
    throw new Error("Resolva a rolagem pendente antes de escolher outra ação.");
  }
  const spec = getDynamicCampEventById(camp.revealedEventId);
  const choice = spec?.choices.find((c) => c.id === input.choiceId);
  const hero = save.party.find((h) => h.id === input.heroId);
  if (!spec || !choice || !hero) {
    throw new Error("Alternativa ou herói inválido para este evento noturno.");
  }
  if (!canHeroActConsciously(hero, save.partyVitals?.[hero.id])) {
    throw new Error(`${hero.name} não está consciente e não pode executar esta ação.`);
  }

  const ts = nowIso(timestamp);
  if (choice.triggersCombat) {
    return startDynamicCampNightCombatInternal(save, camp, false, ts, input.interactiveRolls);
  }

  if (choice.skillId && choice.baseDc !== undefined) {
    const baseBonus = findSkillLine(summarizeBuild(hero).skills, choice.skillId)?.total ?? 0;
    const alertBonus = camp.watchCheck?.detected ? 2 : 0;
    const totalBonus = baseBonus + alertBonus;

    if (input.interactiveRolls?.enabled && typeof input.d20Override !== "number") {
      const skillName = skillLabelPt(choice.skillId);
      const pendingRoll = buildDynamicCampPendingRoll({
        camp,
        hero,
        checkKind: "choice",
        skillId: choice.skillId,
        bonus: totalBonus,
        dc: choice.baseDc,
        dcVisibility: "hidden",
        choiceId: choice.id,
        alertBonus,
        title: `${choice.labelPt} (${skillName}) · ${hero.name}`,
        narrative: `Role ${skillName} para resolver a reação do acampamento.`,
        config: input.interactiveRolls,
      });
      return {
        ...save,
        dynamicCamp: {
          ...camp,
          pendingRoll,
          lastFeedbackPt: `Aguardando rolagem de ${skillName} de ${hero.name}.`,
        },
        revision: save.revision + 1,
        updatedAt: ts,
      };
    }

    const rng = createRng(
      deriveCampStreamSeed(camp.seed, `choice:${choice.id}:${hero.id}`),
    );
    const d20 =
      typeof input.d20Override === "number"
        ? Math.max(1, Math.min(20, Math.floor(input.d20Override)))
        : rollD20(rng);

    return finalizeDynamicCampChoiceSkill({
      save,
      camp,
      spec,
      choice,
      hero,
      d20,
      totalBonus,
      timestamp: ts,
      interactiveRolls: input.interactiveRolls,
    });
  }

  // Escolha determinística sem rolagem (ex.: recuo tático com atraso ou escolha social direta)
  let nextSave = save;
  if (choice.extraDelayMinutes && choice.extraDelayMinutes > 0) {
    nextSave = advanceJourneyGameTime(
      nextSave,
      choice.extraDelayMinutes * 60,
      ts,
      {
        ledgerKey: `camp:${camp.campInstanceId}:choice-delay:${choice.id}`,
        ledgerKind: "camp-settle",
        summaryPt: `${spec.titlePt}: ${choice.labelPt} (+${choice.extraDelayMinutes} min).`,
      },
    );
  }
  const resolution: DynamicCampChoiceResolution = {
    choiceId: choice.id,
    heroId: hero.id,
    heroName: hero.name,
    success: true,
    summaryPt: choice.successTextPt,
  };
  const baseRes = nextSave.journeyResources ?? createInitialJourneyResources();
  const nextResources = appendLedgerEntry(baseRes, {
    key: `camp:${camp.campInstanceId}:resolved`,
    atSeconds: (nextSave.journeyClock ?? createInitialJourneyClock()).elapsedSeconds,
    kind: "camp-settle",
    summaryPt: `${spec.titlePt}: ${resolution.summaryPt}`,
  });

  return {
    ...nextSave,
    journeyResources: nextResources,
    dynamicCamp: {
      ...camp,
      phase: "post_event",
      pendingRoll: null,
      choiceResolution: resolution,
      lastFeedbackPt: resolution.summaryPt,
    },
    revision: nextSave.revision + 1,
    updatedAt: ts,
  };
}

/**
 * Resolve de forma autoritativa, idempotente e fail-closed um `pendingRoll` humano
 * do acampamento dinâmico (vigília, alternativa de perícia ou Cuidados Prolongados).
 * Nunca aceita valor de dado do cliente; valida dono via `authorizeRollResolution`.
 */
export function resolveDynamicCampPendingRoll(
  save: CampaignSaveV1,
  input: {
    rollRequestId: string;
    expectedRollVersion?: number;
    actorUserId?: string | null;
    isLocalSinglePlayer?: boolean;
    source?: "manual" | "timeout";
    nowMs?: number;
    interactiveRolls?: InteractiveRollConfig;
  },
  timestamp?: string,
): CampaignSaveV1 {
  const camp = save.dynamicCamp;
  const req = camp?.pendingRoll;
  if (!camp || !req || req.status !== "pending") {
    throw new Error("Nenhuma rolagem pendente no acampamento.");
  }
  if (req.id !== input.rollRequestId) {
    throw new Error("Identificador de rolagem não corresponde ao pedido ativo.");
  }
  if (
    input.expectedRollVersion !== undefined &&
    req.version !== input.expectedRollVersion
  ) {
    throw new Error("Versão da rolagem desatualizada.");
  }
  if (req.continuation.kind !== "dynamic-camp-check") {
    throw new Error("Continuação de rolagem inválida para acampamento.");
  }

  const ts = nowIso(timestamp);
  const nowMs = input.nowMs ?? (Date.parse(ts) || Date.now());
  const source = input.source ?? "manual";

  const auth = authorizeRollResolution({
    request: req,
    requesterRole: source === "timeout" ? "system-timeout" : "player",
    requesterUserId: input.actorUserId ?? null,
    isLocalSinglePlayer: input.isLocalSinglePlayer,
  });
  if (!auth.ok) {
    throw new Error(auth.error);
  }
  if (source !== "timeout" && nowMs < req.availableAtMs) {
    throw new Error("A janela de rolagem ainda não está disponível.");
  }

  const cont = req.continuation;
  const hero = save.party.find((h) => h.id === cont.heroId);
  if (!hero) {
    throw new Error("Herói da rolagem não encontrado no grupo.");
  }
  if (!canHeroActConsciously(hero, save.partyVitals?.[hero.id])) {
    throw new Error(`${hero.name} não está consciente para concluir a rolagem.`);
  }

  const effectiveSource: "manual" | "timeout" =
    req.deadlineAtMs !== null && nowMs >= req.deadlineAtMs ? "timeout" : source;
  const rng = createRng(deriveCampStreamSeed(camp.seed, `pending-roll:${req.id}`));
  const d20 = rollD20(rng);
  const total = d20 + req.bonus;
  const passed = total >= cont.dc;
  const fallbackLabelPt =
    effectiveSource === "timeout" ? formatFallbackNoticePt(req.timeoutMs) : undefined;
  const bonusStr = req.bonus >= 0 ? `+ ${req.bonus}` : `− ${Math.abs(req.bonus)}`;
  const resolvedReq: PendingRollRequest = {
    ...req,
    status: effectiveSource === "timeout" ? "expired" : "resolved",
    resolutionSource: effectiveSource,
    resolvedAtMs: nowMs,
    ...(input.actorUserId ? { resolvedByUserId: input.actorUserId } : {}),
    version: req.version + 1,
    result: {
      naturalRolls: [d20],
      natural: d20,
      bonus: req.bonus,
      total,
      dc: cont.dc,
      ...(d20 === 20 ? { natural20: true } : d20 === 1 ? { natural1: true } : {}),
      passed,
      summaryPt: `${hero.name}: ${skillLabelPt(cont.skillId)} d20 ${d20} ${bonusStr} = ${total} (${passed ? "sucesso" : "falha"}).`,
      ...(fallbackLabelPt ? { fallbackLabelPt } : {}),
    },
  };

  if (cont.checkKind === "watch") {
    const skillId = cont.skillId === "spot" ? "spot" : "listen";
    return finalizeDynamicCampWatchCheck(
      save,
      camp,
      hero,
      skillId,
      cont.dc,
      req.bonus,
      d20,
      ts,
      resolvedReq,
    );
  }

  if (cont.checkKind === "choice") {
    const spec = camp.revealedEventId ? getDynamicCampEventById(camp.revealedEventId) : undefined;
    const choice = spec?.choices.find((c) => c.id === cont.choiceId);
    if (!spec || !choice) {
      throw new Error("Alternativa do evento noturno não encontrada.");
    }
    return finalizeDynamicCampChoiceSkill({
      save,
      camp,
      spec,
      choice,
      hero,
      d20,
      totalBonus: req.bonus,
      timestamp: ts,
      interactiveRolls: input.interactiveRolls,
      resolvedReq,
    });
  }

  // Cuidados Prolongados (`long-term-care`) -> efetiva descanso D&D 3.5 com o d20 rolado
  const restResult = applyCompletedJourneyRest(
    save,
    toJourneyRestPlan(camp, { healRollD20Override: d20 }),
    ts,
  );
  const nextResolvedRolls = [...(camp.resolvedRolls ?? []), resolvedReq].slice(-12);
  if (cont.forResumeRest) {
    return {
      ...restResult.save,
      dynamicCamp: {
        ...camp,
        phase: "completed_summary",
        pendingRoll: null,
        resolvedRolls: nextResolvedRolls,
        restSummaryPt: restResult.summaryPt,
        lastFeedbackPt: restResult.summaryPt,
      },
      revision: restResult.save.revision + 1,
      updatedAt: ts,
    };
  }
  return {
    ...restResult.save,
    dynamicCamp: {
      ...camp,
      phase: "quiet_resolved",
      revealedEventId: QUIET_NIGHT_EVENT.id,
      revealedEventKind: "quiet",
      interruptAfterMinutes: 0,
      pendingRoll: null,
      resolvedRolls: nextResolvedRolls,
      restSummaryPt: restResult.summaryPt,
      lastFeedbackPt: QUIET_NIGHT_EVENT.signalPromptPt,
    },
    revision: restResult.save.revision + 1,
    updatedAt: ts,
  };
}

/**
 * Expira rolagens humanas vencidas tanto em `dynamicCamp.pendingRoll` (vigília/escolha/cuidados)
 * quanto em `dynamicCamp.nightCombat.interactiveRolls` (iniciativa/saves/perícias em combate noturno).
 */
export function expireDynamicCampPendingRolls(
  save: CampaignSaveV1,
  nowMs: number,
  timestamp?: string,
  options?: { interactiveRolls?: InteractiveRollConfig; prepareFreshStoryCombat?: StoryFreshCombatHook },
): { save: CampaignSaveV1; changed: boolean; resolvedIds: string[] } {
  const camp = save.dynamicCamp;
  if (!camp) return { save, changed: false, resolvedIds: [] };
  const ts = nowIso(timestamp);
  const resolvedIds: string[] = [];
  let cur = save;

  const pendingStandalone = cur.dynamicCamp?.pendingRoll;
  if (
    pendingStandalone &&
    pendingStandalone.status === "pending" &&
    pendingStandalone.deadlineAtMs !== null &&
    nowMs >= pendingStandalone.deadlineAtMs
  ) {
    try {
      cur = resolveDynamicCampPendingRoll(
        cur,
        {
          rollRequestId: pendingStandalone.id,
          source: "timeout",
          nowMs,
          interactiveRolls: options?.interactiveRolls,
        },
        ts,
      );
      resolvedIds.push(pendingStandalone.id);
    } catch {
      // Se o herói ficou incapacitado antes do timeout, cancela apenas a pendência sem conceder sucesso
      if (cur.dynamicCamp) {
        cur = {
          ...cur,
          dynamicCamp: {
            ...cur.dynamicCamp,
            pendingRoll: null,
          },
          revision: cur.revision + 1,
          updatedAt: ts,
        };
      }
    }
  }

  // A standalone timeout can create a fight; prepare its fresh state BEFORE
  // expiring that fight's initiative/rolls. Never run this hook on an active fight.
  cur=applyFreshStoryCombatHook(save,cur,options?.prepareFreshStoryCombat);
  const nightCombat = cur.dynamicCamp?.nightCombat;
  if (cur.dynamicCamp?.phase === "event_combat" && nightCombat?.status === "active") {
    const exp = expirePendingRolls(nightCombat, nowMs, { aooMode: "prompt" });
    if (exp.changed) {
      cur = updateDynamicCampCombat(cur, exp.combat, ts);
      resolvedIds.push(...exp.resolvedIds);
    }
  }

  return { save: cur, changed: cur !== save, resolvedIds };
}

/**
 * Atualiza um combate noturno de acampamento dinâmico, consolidando vitais, slots,
 * consumíveis, companheiros, relógio e XP proporcional (estritamente anti-farm).
 */
export function updateDynamicCampCombat(
  save: CampaignSaveV1,
  combat: CombatState,
  timestamp?: string,
): CampaignSaveV1 {
  const camp = save.dynamicCamp;
  if (!camp || camp.phase !== "event_combat" || !camp.nightCombat) return save;
  if (camp.nightCombat.status !== "active" || camp.nightCombat.seed !== combat.seed) return save;
  const ts = nowIso(timestamp);
  const nextVision = syncCampaignCombatVision(camp.nightCombatVision, combat);

  if (combat.status === "active") {
    return {
      ...save,
      dynamicCamp: {
        ...camp,
        nightCombat: combat,
        ...(nextVision ? { nightCombatVision: nextVision } : {}),
      },
      revision: save.revision + 1,
      updatedAt: ts,
    };
  }

  if (combat.status === "party_lost") {
    return {
      ...save,
      dynamicCamp: {
        ...camp,
        nightCombat: combat,
        ...(nextVision ? { nightCombatVision: nextVision } : {}),
        lastFeedbackPt:
          "O grupo caiu na emboscada noturna. Recomece do checkpoint pré-emboscada ou aceite a derrota consolidando baixas reais.",
      },
      revision: save.revision + 1,
      updatedAt: ts,
    };
  }

  // Vitória no combate noturno: XP proporcional no máximo 1x por estágio (anti-farm!)
  const monsters = persistentRewardMonsters(combat);
  const baseRes = save.journeyResources ?? createInitialJourneyResources();
  const stageRewardCapKey = `camp-night-xp:${camp.chapterId}:${camp.stageId ?? "main"}`;
  const eligibleForXp =
    !camp.nightCombatRewardGranted && !baseRes.settledKeys.includes(stageRewardCapKey);
  const xpEach = eligibleForXp
    ? Math.max(
        0,
        Math.round(
          partyXpGain(
            save.party.map((h) => h.level),
            monsters.map((m) => m.cr),
          ) * 0.5,
        ),
      )
    : 0;

  const rewardedParty =
    xpEach > 0 ? save.party.map((hero) => mergeProgress(hero, xpEach, [], [])) : save.party;
  const combatKey = `dcamp:${camp.campInstanceId}:seed:${combat.seed}:attempt:${camp.nightCheckpoint?.attempt ?? 1}`;
  const consolidated = consolidateCombatVictoryResources({
    save,
    combat,
    rewardedParty,
    combatKey,
    timestamp: ts,
  });
  const nextResources = eligibleForXp
    ? appendLedgerEntry(consolidated.journeyResources, {
        key: stageRewardCapKey,
        atSeconds: consolidated.journeyClock.elapsedSeconds,
        kind: "camp-settle",
        summaryPt: `Emboscada noturna vencida (+${xpEach} XP proporcional por herói, sem farm repetido).`,
      })
    : consolidated.journeyResources;
  const syncedCompanions = syncStoryCompanionsFromCombat(
    save.companions,
    consolidated.party,
    combat,
    ts,
  );
  const nextReturnState = recordFreshStoryCompanionDeaths(
    save.companions, syncedCompanions, save.companionReturnState,
    consolidated.journeyClock.elapsedSeconds,
  );

  return {
    ...save,
    party: consolidated.party,
    partyVitals: consolidated.partyVitals,
    journeyClock: consolidated.journeyClock,
    journeyResources: nextResources,
    ...(syncedCompanions !== undefined ? { companions: syncedCompanions } : {}),
    ...(nextReturnState !== undefined ? { companionReturnState: nextReturnState } : {}),
    dynamicCamp: {
      ...camp,
      phase: "post_event",
      nightCombat: null,
      nightCombatVision: null,
      nightCombatRewardGranted: eligibleForXp,
      nightCombatXpEach: xpEach,
      lastFeedbackPt: eligibleForXp
        ? `Ameaça noturna vencida (+${xpEach} XP por herói). Agora vocês podem retomar o restante do repouso ou levantar acampamento.`
        : "Ameaça noturna vencida (sem XP adicional nesta área). Agora vocês podem retomar o descanso ou seguir viagem.",
    },
    revision: save.revision + 1,
    updatedAt: ts,
  };
}

export function retryDynamicCampCombat(
  save: CampaignSaveV1,
  timestamp?: string,
  options?: { interactiveRolls?: InteractiveRollConfig },
): CampaignSaveV1 {
  const camp = save.dynamicCamp;
  if (
    !camp ||
    camp.phase !== "event_combat" ||
    camp.nightCombat?.status !== "party_lost" ||
    !camp.nightCheckpoint
  ) {
    return save;
  }
  return startDynamicCampNightCombatInternal(
    save,
    camp,
    true,
    nowIso(timestamp),
    options?.interactiveRolls,
  );
}

/**
 * Encerra explicitamente o acampamento aceitando a derrota no combate noturno:
 * consolida mortes (`-10 / dead`), PV reais, slots, consumíveis gastos, Dino e relógio exato,
 * sem conceder descanso nem ressurreição artificial a 1 PV.
 */
export function acceptDynamicCampDefeat(
  save: CampaignSaveV1,
  timestamp?: string,
): CampaignSaveV1 {
  const camp = save.dynamicCamp;
  if (
    !camp ||
    camp.phase !== "event_combat" ||
    camp.nightCombat?.status !== "party_lost"
  ) {
    throw new Error("Só é possível aceitar a derrota quando o combate noturno terminou em derrota.");
  }
  const ts = nowIso(timestamp);
  const combat = camp.nightCombat;
  const combatKey = `dcamp-defeat:${camp.campInstanceId}:seed:${combat.seed}:attempt:${camp.nightCheckpoint?.attempt ?? 1}`;
  const consolidated = consolidateCombatDefeatResources({
    save,
    combat,
    combatKey,
    timestamp: ts,
  });
  const syncedCompanions = syncStoryCompanionsFromCombat(
    save.companions,
    consolidated.party,
    combat,
    ts,
  );
  const nextReturnState = recordFreshStoryCompanionDeaths(
    save.companions, syncedCompanions, save.companionReturnState,
    consolidated.journeyClock.elapsedSeconds,
  );

  return {
    ...save,
    party: consolidated.party,
    partyVitals: consolidated.partyVitals,
    journeyClock: consolidated.journeyClock,
    journeyResources: consolidated.journeyResources,
    ...(syncedCompanions !== undefined ? { companions: syncedCompanions } : {}),
    ...(nextReturnState !== undefined ? { companionReturnState: nextReturnState } : {}),
    dynamicCamp: null,
    revision: save.revision + 1,
    updatedAt: ts,
  };
}

/**
 * Retoma o descanso após superar uma interrupção noturna, cumprindo APENAS as horas restantes
 * (sem contar duas vezes o tempo já decorrido antes da interrupção) e só então efetivando
 * a cura natural D&D 3.5 e as recargas legais por classe.
 */
export function resumeDynamicCampRest(
  save: CampaignSaveV1,
  timestamp?: string,
  options?: { interactiveRolls?: InteractiveRollConfig },
): CampaignSaveV1 {
  const camp = save.dynamicCamp;
  if (!camp || camp.phase !== "post_event" || camp.pendingRoll) return save;
  const ts = nowIso(timestamp);

  // Revalida consciência do curandeiro antes de retomar o descanso
  const conscious = consciousPartyHeroIds(save);
  const activeHealer =
    camp.plan.longTermCareHealerId && conscious.has(camp.plan.longTermCareHealerId)
      ? camp.plan.longTermCareHealerId
      : null;
  const normalizedCamp: DynamicCampState = {
    ...camp,
    plan: {
      ...camp.plan,
      longTermCareHealerId: activeHealer,
      watchHeroIds: camp.plan.watchHeroIds.filter((id) => conscious.has(id) && id !== activeHealer),
    },
  };

  if (options?.interactiveRolls?.enabled && activeHealer) {
    const healerHero = save.party.find((h) => h.id === activeHealer);
    if (healerHero && canHeroActConsciously(healerHero, save.partyVitals?.[healerHero.id])) {
      const healBonus = findSkillLine(summarizeBuild(healerHero).skills, "heal")?.total ?? 0;
      const pendingRoll = buildDynamicCampPendingRoll({
        camp: normalizedCamp,
        hero: healerHero,
        checkKind: "long-term-care",
        skillId: "heal",
        bonus: healBonus,
        dc: 15,
        dcVisibility: "public",
        forResumeRest: true,
        title: `Cuidados Prolongados · ${healerHero.name}`,
        narrative: `Role Cura (CD 15) para dobrar a recuperação natural dos aliados ao concluir o descanso.`,
        config: options.interactiveRolls,
      });
      return {
        ...save,
        dynamicCamp: {
          ...normalizedCamp,
          pendingRoll,
          lastFeedbackPt: `Aguardando teste de Cura de ${healerHero.name} para retomar o descanso.`,
        },
        revision: save.revision + 1,
        updatedAt: ts,
      };
    }
  }

  const restResult = applyCompletedJourneyRest(save, toJourneyRestPlan(normalizedCamp), ts);
  return {
    ...restResult.save,
    dynamicCamp: {
      ...normalizedCamp,
      phase: "completed_summary",
      pendingRoll: null,
      restSummaryPt: restResult.summaryPt,
      lastFeedbackPt: restResult.summaryPt,
    },
    revision: restResult.save.revision + 1,
    updatedAt: ts,
  };
}

/**
 * Encerra o acampamento dinâmico SOMENTE em estados permitidos:
 * `"planning"`, `"quiet_resolved"`, `"post_event"` ou `"completed_summary"`,
 * e nunca enquanto houver `pendingRoll`, ameaça revelada não resolvida (`event_cue`),
 * combate noturno ativo ou derrota não liquidada (`event_combat` / `party_lost`).
 */
export function closeDynamicCamp(
  save: CampaignSaveV1,
  timestamp?: string,
): CampaignSaveV1 {
  const camp = save.dynamicCamp;
  if (!camp) return save;
  if (camp.pendingRoll) {
    throw new Error("Conclua a rolagem pendente antes de encerrar o acampamento.");
  }
  if (camp.phase === "event_cue") {
    throw new Error("A ameaça noturna já foi revelada; resolva o encontro antes de levantar acampamento.");
  }
  if (camp.phase === "event_combat") {
    if (camp.nightCombat?.status === "party_lost") {
      throw new Error(
        "O grupo foi derrotado na emboscada noturna. Recomece do checkpoint pré-luta ou aceite a derrota para consolidar os vitais reais.",
      );
    }
    throw new Error("Termine o combate noturno antes de levantar acampamento.");
  }
  return {
    ...save,
    dynamicCamp: null,
    revision: save.revision + 1,
    updatedAt: nowIso(timestamp),
  };
}

function redactSecretDcText(text: string): string {
  return text.replace(/\s*vs\s+CD\s*\d+/gi, "");
}

/**
 * Sanitiza `dynamicCamp` para projeção segura em Co-op:
 * - REMOVE `secretDraw`, `seed`, `nightCheckpoint` e `nightCombatVision` bruta.
 * - Projeta `pendingRoll` e `resolvedRolls` pelo projetor canônico (`projectInteractiveRollsForViewer`)
 *   ocultando CDs secretas e continuações internas.
 * - Oculta CDs secretas de `watchCheck` e `choiceResolution`.
 */
export function sanitizeDynamicCampForCoopViewer(
  camp: DynamicCampState | null | undefined,
  options?: { viewerUserId?: string | null; controlledHeroIds?: readonly string[] },
): DynamicCampState | null | undefined {
  if (!camp) return camp;
  const syntheticIr: InteractiveRollsState | undefined =
    camp.pendingRoll || (camp.resolvedRolls && camp.resolvedRolls.length > 0)
      ? {
          schemaVersion: INTERACTIVE_ROLL_SCHEMA_VERSION,
          enabled: true,
          phase: "combat",
          timerMode: "timed-10s",
          timerPaused: false,
          defaultTimeoutMs: DEFAULT_INTERACTIVE_ROLL_TIMEOUT_MS,
          nextSeq: 1,
          revision: 1,
          pending: camp.pendingRoll ? [camp.pendingRoll] : [],
          recentResolved: camp.resolvedRolls ?? [],
        }
      : undefined;
  const projectedIr = syntheticIr
    ? projectInteractiveRollsForViewer(syntheticIr, {
        viewerRole: "player",
        viewerUserId: options?.viewerUserId ?? null,
        viewerControlledActorIds: options?.controlledHeroIds
          ? new Set(options.controlledHeroIds)
          : undefined,
      })
    : undefined;

  const safeWatchCheck: DynamicCampWatchCheckResult | null | undefined = camp.watchCheck
    ? {
        ...camp.watchCheck,
        dc: undefined,
        summaryPt: redactSecretDcText(camp.watchCheck.summaryPt),
      }
    : camp.watchCheck;
  const safeChoiceResolution: DynamicCampChoiceResolution | null | undefined = camp.choiceResolution
    ? {
        ...camp.choiceResolution,
        dc: undefined,
        summaryPt: redactSecretDcText(camp.choiceResolution.summaryPt),
      }
    : camp.choiceResolution;

  return {
    ...camp,
    seed: 0,
    secretDraw: null,
    nightCheckpoint: null,
    nightCombatVision: null,
    pendingRoll: projectedIr?.pending[0] ?? null,
    resolvedRolls: projectedIr?.recentResolved ?? [],
    watchCheck: safeWatchCheck,
    choiceResolution: safeChoiceResolution,
    ...(camp.lastFeedbackPt ? { lastFeedbackPt: redactSecretDcText(camp.lastFeedbackPt) } : {}),
  };
}

export function parseDynamicCampState(
  raw: unknown,
  strict = false,
): DynamicCampState | null | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== "object" || Array.isArray(raw)) return strict ? null : undefined;
  const c = raw as Partial<DynamicCampState>;
  const validPhases: ReadonlySet<DynamicCampPhase> = new Set([
    "planning",
    "quiet_resolved",
    "event_cue",
    "event_combat",
    "post_event",
    "completed_summary",
  ]);
  if (
    typeof c.campInstanceId !== "string" ||
    !c.campInstanceId ||
    typeof c.chapterId !== "string" ||
    !c.chapterId ||
    typeof c.phase !== "string" ||
    !validPhases.has(c.phase as DynamicCampPhase) ||
    typeof c.seed !== "number" ||
    !Number.isFinite(c.seed) ||
    !c.plan ||
    typeof c.plan !== "object"
  ) {
    return strict ? null : undefined;
  }
  return structuredClone(c as DynamicCampState);
}
