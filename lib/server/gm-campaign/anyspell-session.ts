import { createHash, randomUUID } from "node:crypto";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { resolveLoadout } from "@/lib/data/srd";
import type { db } from "@/lib/db/client";
import {
  gmCommand,
  gmEncounterRun,
  gmEvent,
  gmHero,
  gmMember,
  gmSession,
} from "@/lib/db/schema";
import { summarizeBuild } from "@/lib/game/build-character";
import { advanceHeroVitalsGameTime } from "@/lib/game/gm-campaign/engine";
import type {
  GmExplorationClock,
  GmSessionSceneState,
} from "@/lib/game/gm-campaign/types";
import {
  ANYSPELL_PREPARATION_MINUTES,
  ANYSPELL_RULE_SPECS,
  ARCANE_LIST_LABEL_PT,
  validateAnyspellPreparation,
} from "@/lib/rules/anyspell";
import { tickActiveEffectsGameTime } from "@/lib/rules/effect-duration";
import { tickTransformationGameTime } from "@/lib/rules/transformation";
import type {
  AnyspellPreparationMeta,
  AnyspellSourceKind,
  HeroVitals,
} from "@/lib/rules/types";
import { resolveCompendiumSubstitutionSpell } from "./artifact-spell-resolver";
import { GmCampaignError } from "./errors";

export type GmCampaignTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export const ANYSPELL_PREPARATION_SECONDS = ANYSPELL_PREPARATION_MINUTES * 60;

export interface SessionAnyspellPrepareInput {
  heroId: string;
  domainSlotCircle: 3 | 6;
  spellId: string;
  entryId?: string;
  progressionId?: string;
  arcaneListId?: string;
  sourceKind: AnyspellSourceKind;
  sourceInstanceId?: string;
  gmAuditNote?: string;
}

export interface SessionAnyspellPartyImpactPreview {
  elapsedSeconds: number;
  elapsedMinutes: number;
  clockBeforeSeconds: number;
  clockAfterSeconds: number;
  activePartyHeroCount: number;
  otherHeroesCount: number;
  /** Efeitos do próprio conjurador que expiram nos +900s (nunca de terceiros). */
  casterExpiringEffectLabels: string[];
  casterTransformationExpires: boolean;
  /** Contagens estritamente agregadas de outros heróis (zero segredo/nome/duração de terceiros). */
  otherHeroesAffectedCount: number;
  otherHeroesExpiringEffectsTotal: number;
  otherHeroesExpiringTransformationsTotal: number;
}

export interface ApplySessionAnyspellPrepareResult {
  nextScene: GmSessionSceneState;
  preparation: AnyspellPreparationMeta;
  expectedDc: number;
  explorationClock: GmExplorationClock;
  previousClockSeconds: number;
  nextClockSeconds: number;
  casterHeroId: string;
  casterHeroName: string;
  affectedHeroCount: number;
  otherHeroesUpdatedCount: number;
  casterExpiredEffectLabels: string[];
  otherHeroesExpiredEffectsCount: number;
  eventSummary: string;
  eventPayload: Record<string, unknown>;
}

export interface ExecuteCampaignSessionAnyspellCommandResult {
  idempotentReplay: boolean;
  receipt: Record<string, unknown>;
  previousSessionRevision: number;
  nextSessionRevision: number;
  preparation?: AnyspellPreparationMeta;
  expectedDc?: number;
  explorationClock?: GmExplorationClock;
  previousClockSeconds?: number;
  nextClockSeconds?: number;
  affectedHeroCount?: number;
  otherHeroesUpdatedCount?: number;
  casterExpiredEffectLabels?: string[];
  otherHeroesExpiredEffectsCount?: number;
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function computeSessionClockSeconds(
  clock: GmExplorationClock | undefined | null,
): number {
  if (!clock) return 0;
  if (typeof clock.elapsedSeconds === "number" && Number.isFinite(clock.elapsedSeconds)) {
    return Math.max(0, Math.floor(clock.elapsedSeconds));
  }
  if (typeof clock.elapsedMinutes === "number" && Number.isFinite(clock.elapsedMinutes)) {
    return Math.max(0, Math.round(clock.elapsedMinutes * 60));
  }
  return 0;
}

export function buildCanonicalAnyspellSessionCommand(
  input: SessionAnyspellPrepareInput,
): { type: "anyspell_prepare" } & SessionAnyspellPrepareInput {
  return {
    type: "anyspell_prepare",
    heroId: input.heroId,
    domainSlotCircle: input.domainSlotCircle,
    spellId: input.spellId,
    ...(input.entryId ? { entryId: input.entryId } : {}),
    ...(input.progressionId ? { progressionId: input.progressionId } : {}),
    ...(input.arcaneListId ? { arcaneListId: input.arcaneListId } : {}),
    sourceKind: input.sourceKind,
    ...(input.sourceInstanceId ? { sourceInstanceId: input.sourceInstanceId } : {}),
    ...(input.gmAuditNote ? { gmAuditNote: input.gmAuditNote } : {}),
  };
}

export function hashCanonicalAnyspellSessionCommand(
  input: SessionAnyspellPrepareInput,
): string {
  return sha256(JSON.stringify(buildCanonicalAnyspellSessionCommand(input)));
}

/**
 * Prévia pura (zero escrita) do impacto de +900s (15 min) no relógio compartilhado e nos
 * efeitos ativos do conjurador e do grupo.
 *
 * Privacidade / anti-vazamento:
 * - Para o conjurador (alvo autorizado), lista os nomes dos efeitos que expiram.
 * - Para demais heróis da campanha, expõe EXCLUSIVAMENTE contagens agregadas (nunca nomes,
 *   origens, durações individuais ou segredos de efeitos de terceiros).
 */
export function previewSessionAnyspellPartyImpact(params: {
  clockBeforeSeconds: number;
  casterHeroId: string;
  activeHeroes: ReadonlyArray<{ heroId: string; vitals: HeroVitals }>;
  elapsedSeconds?: number;
}): SessionAnyspellPartyImpactPreview {
  const elapsedSeconds = params.elapsedSeconds ?? ANYSPELL_PREPARATION_SECONDS;
  const clockBeforeSeconds = Math.max(0, Math.floor(params.clockBeforeSeconds));
  const clockAfterSeconds = clockBeforeSeconds + elapsedSeconds;

  const casterExpiringEffectLabels: string[] = [];
  let casterTransformationExpires = false;
  let otherHeroesAffectedCount = 0;
  let otherHeroesExpiringEffectsTotal = 0;
  let otherHeroesExpiringTransformationsTotal = 0;

  for (const h of params.activeHeroes) {
    const tickedEffects = tickActiveEffectsGameTime(h.vitals.activeEffects, elapsedSeconds, {
      isLongRest: false,
      clearTemporaryConditions: false,
    });
    const tr = h.vitals.activeTransformation;
    const trExpires = Boolean(tr && tickTransformationGameTime(tr, elapsedSeconds).expired);

    if (h.heroId === params.casterHeroId) {
      for (const eff of tickedEffects.expired) {
        casterExpiringEffectLabels.push(eff.label || eff.effectSpecId || eff.id);
      }
      casterTransformationExpires = trExpires;
    } else {
      const expiredCount = tickedEffects.expired.length;
      if (expiredCount > 0 || trExpires || (h.vitals.activeEffects?.length ?? 0) > 0 || Boolean(tr)) {
        otherHeroesAffectedCount += 1;
      }
      otherHeroesExpiringEffectsTotal += expiredCount;
      if (trExpires) otherHeroesExpiringTransformationsTotal += 1;
    }
  }

  return {
    elapsedSeconds,
    elapsedMinutes: elapsedSeconds / 60,
    clockBeforeSeconds,
    clockAfterSeconds,
    activePartyHeroCount: params.activeHeroes.length,
    otherHeroesCount: Math.max(0, params.activeHeroes.length - 1),
    casterExpiringEffectLabels,
    casterTransformationExpires,
    otherHeroesAffectedCount,
    otherHeroesExpiringEffectsTotal,
    otherHeroesExpiringTransformationsTotal,
  };
}

async function appendPublicAnyspellEventTx(
  tx: GmCampaignTx,
  input: {
    campaignId: string;
    sessionId: string;
    actorUserId: string;
    summary: string;
    payload: Record<string, unknown>;
    now: Date;
  },
): Promise<void> {
  const [latest] = await tx
    .select({ maxSeq: sql<number>`coalesce(max(${gmEvent.seq}), 0)` })
    .from(gmEvent)
    .where(eq(gmEvent.sessionId, input.sessionId));
  const nextSeq = Number(latest?.maxSeq ?? 0) + 1;
  await tx.insert(gmEvent).values({
    id: randomUUID(),
    campaignId: input.campaignId,
    sessionId: input.sessionId,
    seq: nextSeq,
    visibility: "public",
    audienceUserIds: null,
    kind: "scene",
    actorUserId: input.actorUserId,
    summary: input.summary,
    payload: input.payload,
    createdAt: input.now,
  });
}

/**
 * Helper canônico transacional do ritual Anyspell / Anyspell Maior na Mesa GM (+900s).
 *
 * PRÉ-CONDIÇÕES DE LOCK (hierarquia `economy-locks.ts` Tier 1 → Tier 8):
 * - Chamador DEVE estar dentro de `db.transaction` já segurando Tier 2
 *   (`lockGmCampaignEconomyTx(tx, campaignId)`) e Tier 7a (`gm_session FOR UPDATE`).
 * - Este helper adquire Tier 7b (`gm_encounter_run` ativo/pausado `FOR UPDATE`) e
 *   Tier 7c (TODOS os `gm_hero` ativos da campanha `FOR UPDATE ORDER BY gm_hero.id ASC`)
 *   para eliminar deadlocks AB-BA e sobrescrita de vitals stale de outros heróis.
 * - Reutilizado igualmente por `executeGmSessionCommand` (Web Mesa) e pelo executor
 *   de cotação MCP (A2), sem chamadas HTTP nem transações aninhadas.
 */
export async function applySessionAnyspellPrepareInTx(
  tx: GmCampaignTx,
  params: {
    campaignId: string;
    sessionRow: typeof gmSession.$inferSelect;
    actorUserId: string;
    isGmActor: boolean;
    /** True somente no fluxo Web Mesa quando o ator é GM; SEMPRE false no MCP. */
    allowGmGrantedSource: boolean;
    /**
     * Quando true (fluxo MCP após ACL + dupla aprovação verificada em Tiers 1–6),
     * ainda exige revalidação de `expectedHeroOwnerUserId` quando informado.
     */
    preAuthorizedActor?: boolean;
    expectedHeroOwnerUserId?: string;
    command: SessionAnyspellPrepareInput;
    idempotencyKey: string;
    now: Date;
    nowIso: string;
    auditOrigin?: "web" | "mcp";
    gmTimeApprovedByUserId?: string;
  },
): Promise<ApplySessionAnyspellPrepareResult> {
  const { campaignId, sessionRow: sess, actorUserId, isGmActor, command: cmd, now, nowIso } = params;

  // Tier 7b: verifica sob lock ausência de encontro ativo ou pausado (tanto por activeRunId quanto por tabela)
  const blockingRuns = await tx
    .select({ id: gmEncounterRun.id, status: gmEncounterRun.status })
    .from(gmEncounterRun)
    .where(
      and(
        eq(gmEncounterRun.sessionId, sess.id),
        eq(gmEncounterRun.campaignId, campaignId),
        inArray(gmEncounterRun.status, ["active", "paused"]),
      ),
    )
    .for("update");

  if ((sess.phase === "combat" && (sess.activeRunId || blockingRuns.length > 0)) || blockingRuns.length > 0) {
    throw new GmCampaignError(
      "Anyspell exige 15 minutos de preparo fora de combate (não pode ser conjurada em ação padrão durante combate ou encontro pausado).",
      409,
    );
  }
  if (sess.phase !== "scene" || sess.closedAt !== null || sess.pausedReason !== null) {
    throw new GmCampaignError(
      "A sessão precisa estar em exploração ativa (fora de pausa/combate) para gastar 15 minutos no preparo do Anyspell.",
      409,
    );
  }

  // Tier 7c: trava TODOS os heróis ativos da campanha em ordem determinística por `id` (`ORDER BY gm_hero.id ASC`)
  // para impedir deadlock AB-BA e garantir que o tick de +900s nunca sobrescreva vitals stale de nenhum aliado.
  const lockedActiveHeroes = await tx
    .select()
    .from(gmHero)
    .where(
      and(
        eq(gmHero.campaignId, campaignId),
        eq(gmHero.status, "active"),
        isNull(gmHero.archivedAt),
      ),
    )
    .orderBy(asc(gmHero.id))
    .for("update");

  const activeMembers = await tx
    .select({ userId: gmMember.userId })
    .from(gmMember)
    .where(and(eq(gmMember.campaignId, campaignId), eq(gmMember.status, "active")));
  const activeMemberIds = new Set(activeMembers.map((m) => m.userId));

  const activePartyHeroes = lockedActiveHeroes.filter((h) => activeMemberIds.has(h.ownerId));
  const heroRow = lockedActiveHeroes.find((h) => h.id === cmd.heroId);
  if (!heroRow) {
    throw new GmCampaignError("Herói não encontrado nesta campanha.", 404);
  }
  if (params.expectedHeroOwnerUserId && heroRow.ownerId !== params.expectedHeroOwnerUserId) {
    throw new GmCampaignError(
      "O dono deste herói de campanha mudou desde a prévia. Gere uma nova prévia.",
      409,
    );
  }
  if (!params.preAuthorizedActor && !isGmActor && heroRow.ownerId !== actorUserId) {
    throw new GmCampaignError(
      "Você só pode preparar magia arcana via Anyspell no seu próprio herói.",
      403,
    );
  }

  const targetSpell = resolveCompendiumSubstitutionSpell(cmd.spellId);
  const summary = summarizeBuild(heroRow.build);
  const restEpoch = heroRow.vitals.spellRestEpoch ?? 1;
  const validation = validateAnyspellPreparation({
    build: heroRow.build,
    wisdomScore: summary.scores.wis,
    entryId: cmd.entryId,
    progressionId: cmd.progressionId,
    domainSlotCircle: cmd.domainSlotCircle,
    targetSpell,
    arcaneListId: cmd.arcaneListId,
    sourceKind: cmd.sourceKind,
    sourceInstanceId: cmd.sourceInstanceId,
    gmAuditNote: cmd.gmAuditNote,
    allowGmGrantedSource: params.allowGmGrantedSource,
    inCombat: false,
    spentPreparedEntryIds: heroRow.vitals.spentPreparedEntryIds,
    existingPreparations: {
      ...(heroRow.build.grimoire?.anyspellPreparations ?? {}),
      ...(heroRow.vitals.anyspellPreparations ?? {}),
    },
    restEpoch,
    idempotencyKey: params.idempotencyKey,
    nowIso,
  });
  if (!validation.ok) {
    throw new GmCampaignError(validation.error, validation.status);
  }

  const prep = validation.preparation;
  const elapsedSeconds = ANYSPELL_PREPARATION_SECONDS;
  const previousClockSeconds = computeSessionClockSeconds(sess.scene.explorationClock);
  const nextClockSeconds = previousClockSeconds + elapsedSeconds;
  const nextClockMinutes = nextClockSeconds / 60;

  const nextClock: GmExplorationClock = {
    elapsedMinutes: nextClockMinutes,
    elapsedSeconds: nextClockSeconds,
    lastAdvanceLabel: `Anyspell (${heroRow.name}: ${prep.arcaneSpellNamePt}, +15 min)`,
    updatedAt: nowIso,
  };
  const nextScene: GmSessionSceneState = {
    ...structuredClone(sess.scene),
    explorationClock: nextClock,
  };

  // Calcula expiração apenas para telemetria agregada segura (sem alterar regras de tick)
  const casterExpiredEffectLabels = tickActiveEffectsGameTime(
    heroRow.vitals.activeEffects,
    elapsedSeconds,
    { isLongRest: false, clearTemporaryConditions: false },
  ).expired.map((eff) => eff.label || eff.effectSpecId || eff.id);

  // Avança o tempo de jogo em 15 minutos (+900s) sobre vitais ativos do grupo e grava o preparo atômico no herói
  const updatedHeroVitals = advanceHeroVitalsGameTime(
    {
      ...heroRow.vitals,
      anyspellPreparations: {
        ...(heroRow.vitals.anyspellPreparations ?? {}),
        [prep.entryId]: prep,
      },
      updatedAt: nowIso,
    },
    elapsedSeconds,
    nowIso,
  );
  await tx
    .update(gmHero)
    .set({ vitals: updatedHeroVitals, updatedAt: now })
    .where(and(eq(gmHero.id, heroRow.id), eq(gmHero.campaignId, campaignId)));

  let otherHeroesUpdatedCount = 0;
  let otherHeroesExpiredEffectsCount = 0;
  for (const other of activePartyHeroes) {
    if (other.id === heroRow.id) continue;
    const otherExpired = tickActiveEffectsGameTime(
      other.vitals.activeEffects,
      elapsedSeconds,
      { isLongRest: false, clearTemporaryConditions: false },
    ).expired.length;
    otherHeroesExpiredEffectsCount += otherExpired;

    const ticked = advanceHeroVitalsGameTime(other.vitals, elapsedSeconds, nowIso);
    if (ticked !== other.vitals) {
      otherHeroesUpdatedCount += 1;
      await tx
        .update(gmHero)
        .set({ vitals: ticked, updatedAt: now })
        .where(and(eq(gmHero.id, other.id), eq(gmHero.campaignId, campaignId)));
    }
  }

  const loadoutAsf = resolveLoadout(heroRow.build).arcaneSpellFailure;
  const anyspellLabel = ANYSPELL_RULE_SPECS[prep.anyspellSpellId].namePt;
  const asfNote =
    prep.hasSomaticComponent && loadoutAsf > 0
      ? ` · Falha arcana ${loadoutAsf}% (gestual)`
      : prep.hasSomaticComponent
        ? " · Falha arcana 0%"
        : " · Sem componente gestual (sem falha arcana)";
  const execNote = prep.requiresManualAdjudication
    ? " · Adjudicação manual do Mestre"
    : " · Executável no motor";

  const eventSummary =
    `[Anyspell · 15 min] ${heroRow.name} preparou ${prep.arcaneSpellNamePt} ` +
    `(${prep.arcaneCircle}º arcano · ${ARCANE_LIST_LABEL_PT[prep.arcaneListId]}) no espaço de domínio de ${prep.domainSlotCircle}º círculo ` +
    `via ${anyspellLabel} · NC ${prep.casterLevel} · CD ${validation.expectedDc} (Sabedoria)${asfNote}${execNote} · ` +
    `Fonte: ${prep.sourceLabel} (não consumida) · Relógio da cena: ${nextClockMinutes} min (+15 min).`;

  const eventPayload: Record<string, unknown> = {
    heroId: heroRow.id,
    entryId: prep.entryId,
    anyspellSpellId: prep.anyspellSpellId,
    domainSlotCircle: prep.domainSlotCircle,
    arcaneSpellId: prep.arcaneSpellId,
    arcaneListId: prep.arcaneListId,
    arcaneCircle: prep.arcaneCircle,
    casterLevel: prep.casterLevel,
    expectedDc: validation.expectedDc,
    sourceKind: prep.sourceKind,
    sourceLabel: prep.sourceLabel,
    requiresManualAdjudication: prep.requiresManualAdjudication,
    elapsedMinutes: nextClockMinutes,
    ...(params.auditOrigin === "mcp" ? { auditOrigin: "mcp" } : {}),
    ...(params.gmTimeApprovedByUserId
      ? { gmTimeApprovedByUserId: params.gmTimeApprovedByUserId }
      : {}),
  };

  // Tier 8a: registra evento público na linha do tempo da sessão
  await appendPublicAnyspellEventTx(tx, {
    campaignId,
    sessionId: sess.id,
    actorUserId,
    summary: eventSummary,
    payload: eventPayload,
    now,
  });

  return {
    nextScene,
    preparation: prep,
    expectedDc: validation.expectedDc,
    explorationClock: nextClock,
    previousClockSeconds,
    nextClockSeconds,
    casterHeroId: heroRow.id,
    casterHeroName: heroRow.name,
    affectedHeroCount: 1 + otherHeroesUpdatedCount,
    otherHeroesUpdatedCount,
    casterExpiredEffectLabels,
    otherHeroesExpiredEffectsCount,
    eventSummary,
    eventPayload,
  };
}

/**
 * Executa a transação canônica completa de `anyspell_prepare` dentro de uma transação já aberta
 * que segura Tier 2 (`lockGmCampaignEconomyTx(tx, campaignId)`):
 * trava `gm_session`, valida idempotência em `gm_command` + CAS em `gm_session.revision`,
 * aplica `applySessionAnyspellPrepareInTx`, atualiza `gm_session` e grava `gm_command`
 * no mesmo commit atômico (sem segunda transação nem chamada HTTP).
 */
export async function executeCampaignSessionAnyspellCommandInTx(
  tx: GmCampaignTx,
  params: {
    campaignId: string;
    sessionId: string;
    actorUserId: string;
    isGmActor: boolean;
    allowGmGrantedSource: boolean;
    preAuthorizedActor?: boolean;
    expectedHeroOwnerUserId?: string;
    expectedSessionRevision: number;
    expectedClockSeconds?: number;
    idempotencyKey: string;
    command: SessionAnyspellPrepareInput;
    now?: Date;
    auditOrigin?: "web" | "mcp";
    gmTimeApprovedByUserId?: string;
  },
): Promise<ExecuteCampaignSessionAnyspellCommandResult> {
  const {
    campaignId,
    sessionId,
    actorUserId,
    isGmActor,
    allowGmGrantedSource,
    preAuthorizedActor,
    expectedHeroOwnerUserId,
    expectedSessionRevision,
    expectedClockSeconds,
    idempotencyKey,
    command,
  } = params;
  const now = params.now ?? new Date();
  const nowIso = now.toISOString();
  const payloadHash = hashCanonicalAnyspellSessionCommand(command);

  // Tier 7a: trava gm_session FOR UPDATE
  const [sess] = await tx
    .select()
    .from(gmSession)
    .where(and(eq(gmSession.id, sessionId), eq(gmSession.campaignId, campaignId)))
    .for("update");
  if (!sess) {
    throw new GmCampaignError("Sessão indisponível.", 404);
  }

  // Idempotência canônica em `gm_command` (mesma sessão + ator + chave)
  const [prior] = await tx
    .select()
    .from(gmCommand)
    .where(
      and(
        eq(gmCommand.sessionId, sessionId),
        eq(gmCommand.actorId, actorUserId),
        eq(gmCommand.idempotencyKey, idempotencyKey),
      ),
    );
  if (prior) {
    if (prior.payloadHash !== payloadHash) {
      throw new GmCampaignError(
        "Chave de idempotência reutilizada com comando diferente.",
        409,
        sess.revision,
      );
    }
    return {
      idempotentReplay: true,
      receipt: prior.receipt,
      previousSessionRevision: Math.max(0, prior.resultingRevision - 1),
      nextSessionRevision: prior.resultingRevision,
    };
  }

  if (sess.revision !== expectedSessionRevision) {
    throw new GmCampaignError(
      `A mesa foi atualizada (revisão atual ${sess.revision}, esperada ${expectedSessionRevision}). Recarregue o estado atual.`,
      409,
      sess.revision,
    );
  }

  if (sess.phase === "closed" || sess.closedAt !== null) {
    throw new GmCampaignError("Esta sessão já foi encerrada.", 409, sess.revision);
  }
  if (sess.phase === "paused" || sess.pausedReason !== null) {
    throw new GmCampaignError(
      "A sessão está pausada pelo mestre. Aguarde a retomada.",
      409,
      sess.revision,
    );
  }

  if (expectedClockSeconds !== undefined) {
    const liveClockSeconds = computeSessionClockSeconds(sess.scene.explorationClock);
    if (liveClockSeconds !== expectedClockSeconds) {
      throw new GmCampaignError(
        `O relógio da sessão avançou (${liveClockSeconds}s atual vs ${expectedClockSeconds}s esperado). Gere uma nova prévia.`,
        409,
        sess.revision,
      );
    }
  }

  const applied = await applySessionAnyspellPrepareInTx(tx, {
    campaignId,
    sessionRow: sess,
    actorUserId,
    isGmActor,
    allowGmGrantedSource,
    preAuthorizedActor,
    expectedHeroOwnerUserId,
    command,
    idempotencyKey,
    now,
    nowIso,
    auditOrigin: params.auditOrigin,
    gmTimeApprovedByUserId: params.gmTimeApprovedByUserId,
  });

  const nextRevision = sess.revision + 1;
  await tx
    .update(gmSession)
    .set({
      phase: "scene",
      revision: nextRevision,
      scene: applied.nextScene,
      updatedAt: now,
    })
    .where(and(eq(gmSession.id, sessionId), eq(gmSession.campaignId, campaignId)));

  const receipt: Record<string, unknown> = {
    ok: true,
    revision: nextRevision,
    phase: "scene",
    anyspellPreparation: applied.preparation,
    explorationClock: applied.explorationClock,
  };

  // Tier 8b: grava `gm_command` idempotente na mesma transação
  await tx.insert(gmCommand).values({
    id: randomUUID(),
    campaignId,
    sessionId,
    actorId: actorUserId,
    idempotencyKey,
    payloadHash,
    resultingRevision: nextRevision,
    receipt,
    createdAt: now,
  });

  return {
    idempotentReplay: false,
    receipt,
    previousSessionRevision: sess.revision,
    nextSessionRevision: nextRevision,
    preparation: applied.preparation,
    expectedDc: applied.expectedDc,
    explorationClock: applied.explorationClock,
    previousClockSeconds: applied.previousClockSeconds,
    nextClockSeconds: applied.nextClockSeconds,
    affectedHeroCount: applied.affectedHeroCount,
    otherHeroesUpdatedCount: applied.otherHeroesUpdatedCount,
    casterExpiredEffectLabels: applied.casterExpiredEffectLabels,
    otherHeroesExpiredEffectsCount: applied.otherHeroesExpiredEffectsCount,
  };
}
