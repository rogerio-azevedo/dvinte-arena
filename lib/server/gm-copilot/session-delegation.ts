import {assertNoSnaMesaWritePolicy} from "@/lib/server/gm-campaign/sna-pilot-write-guard";
import { randomUUID } from "node:crypto";
import { and, desc, eq, gt, inArray, isNull } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  gmCampaign,
  gmCommand,
  gmCopilotCombatDelegation,
  gmCopilotGrant,
  gmEncounterRun,
  gmEvent,
  gmMember,
  gmSession,
  gmSessionCopilotConfig,
  type GmCopilotDelegationStatus,
  type GmCopilotDelegationTurnState,
} from "@/lib/db/schema";
import {
  combatConcealmentForAttack,
  resolveCombatActionWithFogBump,
  syncRunAooClock,
  syncRunVisionMemory,
} from "@/lib/game/gm-campaign/engine";
import { buildCombatRollEventPayload } from "@/lib/game/gm-campaign/projection";
import type { GmEncounterRunData, GmSessionPhase } from "@/lib/game/gm-campaign/types";
import {
  buildDelegatedPerceptionProjection,
  computeLegalActionKey,
  delegationDirectiveSchema,
  describeLegalAction,
  evaluateDelegationStopConditions,
  filterLegalActionsByPerception,
  matchActionAgainstLegal,
  validateDelegatedCombatants,
  type DelegationDirective,
} from "@/lib/game/gm-copilot/delegation";
import {
  currentActor,
  getLegalActions,
  publicAc,
  type ApplyActionOptions,
} from "@/lib/rules/combat/engine";
import {
  authorizeRollResolution,
  findRollRequest,
  hasBlockingPendingRolls,
} from "@/lib/rules/interactive-rolls";
import type { CombatAction } from "@/lib/rules/types";
import { GmCampaignError } from "@/lib/server/gm-campaign/errors";
import {
  appendGmSessionEventTx,
  executeGmSessionCommand,
  syncCombatHeroVitalsTx,
} from "@/lib/server/gm-campaign/store";
import { assertSafeNarrativeString } from "./character-build";
import {
  isMcpDelegatedCombatAllowedForUser,
  isMcpDelegatedCombatEnabled,
} from "./config";
import {
  McpAuthzError,
  requireAuthorizedCampaignGrant,
  runAuthorizedIdempotentWriteTx,
  writeCopilotAuditLog,
  type VerifiedMcpPrincipal,
} from "./grants";
import { assertLiveSessionReadEnabled } from "./session-config";
import {
  McpDomainValidationError,
  UNTRUSTED_DATA_NOTICE,
  hashPayload,
} from "./tools";

export const DEFAULT_DELEGATION_TTL_MINUTES = 120;
export const MAX_DELEGATION_TTL_MINUTES = 240;

function isMissingRelationError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code =
    (err as { code?: unknown; cause?: { code?: unknown } }).code ??
    (err as { cause?: { code?: unknown } }).cause?.code;
  return code === "42P01";
}

function assertSafeDirectiveTexts(directive: DelegationDirective): void {
  const checks: Array<[string, string | undefined]> = [
    ["globalGoal", directive.globalGoal],
  ];
  for (const [cid, entry] of Object.entries(directive.combatantDirectives)) {
    checks.push([`combatantDirectives.${cid}.roleIntent`, entry.roleIntent]);
    checks.push([`combatantDirectives.${cid}.narrativeLimits`, entry.narrativeLimits]);
    entry.tacticalGoals.forEach((g, idx) =>
      checks.push([`combatantDirectives.${cid}.tacticalGoals[${idx}]`, g]),
    );
    entry.restrictions.forEach((r, idx) =>
      checks.push([`combatantDirectives.${cid}.restrictions[${idx}]`, r]),
    );
    entry.victoryConditions.forEach((v, idx) =>
      checks.push([`combatantDirectives.${cid}.victoryConditions[${idx}]`, v]),
    );
    entry.defeatOrRetreatConditions.forEach((d, idx) =>
      checks.push([`combatantDirectives.${cid}.defeatOrRetreatConditions[${idx}]`, d]),
    );
  }
  for (const [label, value] of checks) {
    if (!value) continue;
    const problem = assertSafeNarrativeString(value, label);
    if (problem) {
      throw new GmCampaignError(problem, 400);
    }
  }
}

export interface CombatDelegationDto {
  id: string;
  campaignId: string;
  sessionId: string;
  encounterRunId: string;
  allowedClientId: string;
  status: GmCopilotDelegationStatus;
  pauseReason: string | null;
  delegatedCombatantIds: string[];
  directive: DelegationDirective;
  turnState: GmCopilotDelegationTurnState | null;
  expiresAt: string;
  revokedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SessionDelegationOverviewDto {
  delegatedCombatFeatureEnabled: boolean;
  delegatedCombatAllowedForUser: boolean;
  sessionId: string;
  campaignId: string;
  phase: GmSessionPhase;
  revision: number;
  encounterRunId: string | null;
  encounterTitle: string | null;
  currentActorId: string | null;
  currentActorName: string | null;
  isPendingAoo: boolean;
  pendingAooReactorId: string | null;
  eligibleCombatants: Array<{
    id: string;
    name: string;
    team: "party" | "monsters";
    kind: "pc" | "monster";
    hp: number;
    maxHp: number;
    conditions: string[];
    unitControl: "manual" | "auto";
  }>;
  authorizedClients: Array<{
    clientId: string;
    clientName: string;
    hasDelegateScope: boolean;
  }>;
  delegation: CombatDelegationDto | null;
  recentAudit: Array<{
    id: string;
    seq: number;
    summary: string;
    createdAt: string;
    payload: Record<string, unknown> | null;
  }>;
}

function rowToDelegationDto(
  row: typeof gmCopilotCombatDelegation.$inferSelect,
  nowMs = Date.now(),
): CombatDelegationDto {
  const directive = delegationDirectiveSchema.parse(row.directiveJson);
  const expiredNow =
    (row.status === "active" || row.status === "paused_for_gm") &&
    row.expiresAt.getTime() <= nowMs;
  return {
    id: row.id,
    campaignId: row.campaignId,
    sessionId: row.sessionId,
    encounterRunId: row.encounterRunId,
    allowedClientId: row.allowedClientId,
    status: expiredNow ? "expired" : row.status,
    pauseReason: row.pauseReason,
    delegatedCombatantIds: [...row.delegatedCombatantIds],
    directive,
    turnState: row.turnStateJson ?? null,
    expiresAt: row.expiresAt.toISOString(),
    revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function requireActiveGmOnSession(
  userId: string,
  campaignId: string,
  sessionId: string,
) {
  const [member] = await db
    .select({ role: gmMember.role })
    .from(gmMember)
    .where(
      and(
        eq(gmMember.campaignId, campaignId),
        eq(gmMember.userId, userId),
        eq(gmMember.status, "active"),
      ),
    );
  if (!member) throw new GmCampaignError("Sessão indisponível.", 404);
  if (member.role !== "gm") {
    throw new GmCampaignError(
      "Apenas o mestre pode gerenciar a condução delegada de encontros.",
      403,
    );
  }
  const [sess] = await db
    .select()
    .from(gmSession)
    .where(and(eq(gmSession.id, sessionId), eq(gmSession.campaignId, campaignId)));
  if (!sess) throw new GmCampaignError("Sessão não encontrada.", 404);
  return sess;
}

/**
 * Consulta completa do estado de delegação para a UI privada do Mestre.
 * Estritamente GM-only (jogadores recebem 403).
 */
export async function getSessionDelegationForGm(
  userId: string,
  email: string | null | undefined,
  campaignId: string,
  sessionId: string,
): Promise<SessionDelegationOverviewDto> {
  const sess = await requireActiveGmOnSession(userId, campaignId, sessionId);
  const featureEnabled = isMcpDelegatedCombatEnabled();
  const allowedForUser = isMcpDelegatedCombatAllowedForUser(userId, email);

  let runRow: typeof gmEncounterRun.$inferSelect | undefined;
  if (sess.activeRunId) {
    const [r] = await db
      .select()
      .from(gmEncounterRun)
      .where(
        and(
          eq(gmEncounterRun.id, sess.activeRunId),
          eq(gmEncounterRun.sessionId, sess.id),
        ),
      );
    runRow = r;
  }

  const combat = runRow?.data.combat;
  const activeActor =
    combat && combat.initiative.length > 0 ? currentActor(combat) : null;
  const eligibleCombatants = runRow
    ? runRow.data.combat.combatants
        .filter((c) => !c.ownerId)
        .map((c) => ({
          id: c.id,
          name: c.name,
          team: c.team,
          kind: c.kind,
          hp: c.hp,
          maxHp: c.maxHp,
          conditions: [...c.conditions],
          unitControl: (runRow!.data.unitControl[c.id] ?? "auto") as "manual" | "auto",
        }))
    : [];

  // Clientes OAuth ativos autorizados nesta campanha
  const now = new Date();
  const grantRows = await db
    .select({
      clientId: gmCopilotGrant.clientId,
      clientName: gmCopilotGrant.clientName,
      scopes: gmCopilotGrant.scopes,
    })
    .from(gmCopilotGrant)
    .where(
      and(
        eq(gmCopilotGrant.userId, userId),
        eq(gmCopilotGrant.campaignId, campaignId),
        isNull(gmCopilotGrant.revokedAt),
        gt(gmCopilotGrant.expiresAt, now),
      ),
    )
    .orderBy(desc(gmCopilotGrant.createdAt));

  const clientMap = new Map<
    string,
    { clientId: string; clientName: string; hasDelegateScope: boolean }
  >();
  for (const g of grantRows) {
    const existing = clientMap.get(g.clientId);
    const hasDel = g.scopes.includes("session:combat:delegate");
    if (!existing) {
      clientMap.set(g.clientId, {
        clientId: g.clientId,
        clientName: g.clientName,
        hasDelegateScope: hasDel,
      });
    } else if (hasDel) {
      existing.hasDelegateScope = true;
    }
  }

  let delegation: CombatDelegationDto | null = null;
  if (runRow) {
    try {
      const [row] = await db
        .select()
        .from(gmCopilotCombatDelegation)
        .where(
          and(
            eq(gmCopilotCombatDelegation.encounterRunId, runRow.id),
            eq(gmCopilotCombatDelegation.sessionId, sess.id),
            inArray(gmCopilotCombatDelegation.status, ["active", "paused_for_gm"]),
          ),
        )
        .orderBy(desc(gmCopilotCombatDelegation.createdAt))
        .limit(1);
      if (row) {
        delegation = rowToDelegationDto(row, now.getTime());
      }
    } catch (err) {
      if (!isMissingRelationError(err)) throw err;
    }
  }

  // Auditoria privada recente da delegação nesta sessão
  const secretEvents = await db
    .select({
      id: gmEvent.id,
      seq: gmEvent.seq,
      summary: gmEvent.summary,
      payload: gmEvent.payload,
      createdAt: gmEvent.createdAt,
    })
    .from(gmEvent)
    .where(
      and(
        eq(gmEvent.sessionId, sess.id),
        eq(gmEvent.campaignId, campaignId),
        eq(gmEvent.visibility, "gm-secret"),
      ),
    )
    .orderBy(desc(gmEvent.seq))
    .limit(60);

  const recentAudit = secretEvents
    .filter(
      (ev) =>
        ev.payload &&
        typeof ev.payload === "object" &&
        (ev.payload as { source?: unknown }).source === "copilot_delegation",
    )
    .slice(0, 20)
    .map((ev) => ({
      id: ev.id,
      seq: ev.seq,
      summary: ev.summary,
      createdAt: ev.createdAt.toISOString(),
      payload: ev.payload ?? null,
    }));

  return {
    delegatedCombatFeatureEnabled: featureEnabled,
    delegatedCombatAllowedForUser: allowedForUser,
    sessionId: sess.id,
    campaignId: sess.campaignId,
    phase: sess.phase,
    revision: sess.revision,
    encounterRunId: runRow?.id ?? null,
    encounterTitle: runRow?.data.title ?? null,
    currentActorId: activeActor?.id ?? null,
    currentActorName: activeActor?.name ?? null,
    isPendingAoo: Boolean(combat?.pendingAoo),
    pendingAooReactorId: combat?.pendingAoo?.reactorId ?? null,
    eligibleCombatants,
    authorizedClients: Array.from(clientMap.values()),
    delegation,
    recentAudit,
  };
}

/**
 * Cria (ou substitui) um contrato/lease de delegação tática para o encontro ativo.
 * Chamável EXCLUSIVAMENTE pela UI web autenticada do Mestre (cookie + CSRF).
 */
export async function createOrUpdateDelegationAsGm(params: {
  userId: string;
  email: string | null | undefined;
  campaignId: string;
  sessionId: string;
  allowedClientId: string;
  delegatedCombatantIds: string[];
  directive: DelegationDirective;
  ttlMinutes?: number;
  origin?: string | null;
}): Promise<CombatDelegationDto> {
  if (!isMcpDelegatedCombatEnabled()) {
    throw new GmCampaignError(
      "Condução delegada de encontros está desligada neste ambiente (MCP_DELEGATED_COMBAT_ENABLED=false).",
      503,
    );
  }
  if (!isMcpDelegatedCombatAllowedForUser(params.userId, params.email)) {
    throw new GmCampaignError(
      "Sua conta não está habilitada no piloto de condução delegada.",
      403,
    );
  }

  const parsedDirective = delegationDirectiveSchema.parse(params.directive);
  assertSafeDirectiveTexts(parsedDirective);

  const ttlMinutes = Math.max(
    10,
    Math.min(
      MAX_DELEGATION_TTL_MINUTES,
      Math.floor(params.ttlMinutes ?? DEFAULT_DELEGATION_TTL_MINUTES),
    ),
  );

  let created: CombatDelegationDto;
  try {
    created = await db.transaction(async (tx) => {
      const [member] = await tx
        .select({ role: gmMember.role })
        .from(gmMember)
        .where(
          and(
            eq(gmMember.campaignId, params.campaignId),
            eq(gmMember.userId, params.userId),
            eq(gmMember.status, "active"),
          ),
        );
      if (!member) throw new GmCampaignError("Sessão indisponível.", 404);
      if (member.role !== "gm") {
        throw new GmCampaignError(
          "Apenas o mestre pode ativar delegação tática.",
          403,
        );
      }

      const [sess] = await tx
        .select()
        .from(gmSession)
        .where(
          and(
            eq(gmSession.id, params.sessionId),
            eq(gmSession.campaignId, params.campaignId),
          ),
        )
        .for("update");
      if (!sess) throw new GmCampaignError("Sessão não encontrada.", 404);
      if (sess.phase !== "combat" && sess.phase !== "paused") {
        throw new GmCampaignError(
          "A delegação tática só pode ser ativada durante um encontro de combate ativo.",
          409,
        );
      }
      if (!sess.activeRunId) {
        throw new GmCampaignError("Não há encontro ativo nesta sessão.", 409);
      }

      const [runRow] = await tx
        .select()
        .from(gmEncounterRun)
        .where(
          and(
            eq(gmEncounterRun.id, sess.activeRunId),
            eq(gmEncounterRun.sessionId, sess.id),
          ),
        )
        .for("update");
      if (!runRow || runRow.status === "finished" || runRow.data.combat.status !== "active") {
        throw new GmCampaignError("O encontro já foi finalizado.", 409);
      }

      assertNoSnaMesaWritePolicy(runRow.data,sess.revision);

      // Garante que o cliente OAuth escolhido possui grant ativo do Mestre nesta campanha
      const now = new Date();
      const [grant] = await tx
        .select({ id: gmCopilotGrant.id, clientName: gmCopilotGrant.clientName })
        .from(gmCopilotGrant)
        .where(
          and(
            eq(gmCopilotGrant.userId, params.userId),
            eq(gmCopilotGrant.campaignId, params.campaignId),
            eq(gmCopilotGrant.clientId, params.allowedClientId),
            isNull(gmCopilotGrant.revokedAt),
            gt(gmCopilotGrant.expiresAt, now),
          ),
        )
        .limit(1);
      if (!grant) {
        throw new GmCampaignError(
          "Cliente OAuth selecionado não possui autorização ativa nesta campanha.",
          403,
        );
      }

      // Invariante obrigatória de servidor: somente !ownerId
      const validation = validateDelegatedCombatants(
        runRow.data.combat.combatants,
        params.delegatedCombatantIds,
      );
      if (!validation.ok) {
        throw new GmCampaignError(
          `${validation.code}: ${validation.message}`,
          400,
        );
      }

      // Revoga delegação anterior ativa/pausada na mesma run
      await tx
        .update(gmCopilotCombatDelegation)
        .set({
          status: "revoked",
          revokedAt: now,
          pauseReason: "Substituída por nova configuração do Mestre.",
          updatedAt: now,
        })
        .where(
          and(
            eq(gmCopilotCombatDelegation.encounterRunId, runRow.id),
            inArray(gmCopilotCombatDelegation.status, ["active", "paused_for_gm"]),
          ),
        );

      const id = randomUUID();
      const expiresAt = new Date(now.getTime() + ttlMinutes * 60 * 1000);

      // Garante que o acesso ao vivo (Leitura) da sessão esteja habilitado enquanto a delegação durar
      const [existingCfg] = await tx
        .select()
        .from(gmSessionCopilotConfig)
        .where(eq(gmSessionCopilotConfig.sessionId, sess.id));
      const cfgExpiresAt =
        existingCfg?.expiresAt && existingCfg.expiresAt.getTime() > expiresAt.getTime()
          ? existingCfg.expiresAt
          : expiresAt;
      await tx
        .insert(gmSessionCopilotConfig)
        .values({
          sessionId: sess.id,
          campaignId: params.campaignId,
          readEnabled: true,
          proposeEnabled: Boolean(existingCfg?.proposeEnabled),
          enabledByUserId: params.userId,
          enabledAt: existingCfg?.enabledAt ?? now,
          expiresAt: cfgExpiresAt,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: gmSessionCopilotConfig.sessionId,
          set: {
            readEnabled: true,
            enabledByUserId: params.userId,
            enabledAt: existingCfg?.enabledAt ?? now,
            expiresAt: cfgExpiresAt,
            updatedAt: now,
          },
        });

      const [inserted] = await tx
        .insert(gmCopilotCombatDelegation)
        .values({
          id,
          campaignId: params.campaignId,
          sessionId: sess.id,
          encounterRunId: runRow.id,
          grantedByUserId: params.userId,
          allowedClientId: params.allowedClientId,
          status: "active",
          pauseReason: null,
          delegatedCombatantIds: validation.ids,
          directiveJson: parsedDirective as unknown as Record<string, unknown>,
          turnStateJson: null,
          expiresAt,
          createdAt: now,
          updatedAt: now,
        })
        .returning();

      const names = validation.ids
        .map((cid) => runRow.data.combat.combatants.find((c) => c.id === cid)?.name ?? cid)
        .join(", ");

      await appendGmSessionEventTx(tx, {
        campaignId: params.campaignId,
        sessionId: sess.id,
        visibility: "gm-secret",
        kind: "system",
        actorUserId: params.userId,
        summary: `[Mestre · Delegação] Ativada para: ${names} (AoO: ${parsedDirective.aooPolicy}, Visão: ${parsedDirective.visibilityPolicy}).`,
        payload: {
          source: "copilot_delegation",
          event: "activated",
          delegationId: id,
          encounterRunId: runRow.id,
          allowedClientId: params.allowedClientId,
          delegatedCombatantIds: validation.ids,
          aooPolicy: parsedDirective.aooPolicy,
          visibilityPolicy: parsedDirective.visibilityPolicy,
        },
      });

      return rowToDelegationDto(inserted!, now.getTime());
    });
  } catch (err) {
    if (isMissingRelationError(err)) {
      throw new GmCampaignError(
        "Tabela de delegação pendente de migração (execute npm run db:migrate).",
        503,
      );
    }
    throw err;
  }

  await writeCopilotAuditLog({
    correlationId: randomUUID(),
    userId: params.userId,
    clientId: "dvinte-web-ui",
    campaignId: params.campaignId,
    action: "web.delegation.activate",
    origin: params.origin ?? null,
    resourceId: created.id,
    outcome: "ok",
  });

  return created;
}

/**
 * Controles de 1 clique do Mestre sobre a delegação ativa:
 * pause | resume | revoke | remove_combatant | update_directive | fallback_local_turn
 */
export async function controlDelegationAsGm(params: {
  userId: string;
  email: string | null | undefined;
  campaignId: string;
  sessionId: string;
  delegationId: string;
  action:
    | "pause"
    | "resume"
    | "revoke"
    | "remove_combatant"
    | "update_directive"
    | "fallback_local_turn";
  combatantId?: string;
  delegatedCombatantIds?: string[];
  directive?: DelegationDirective;
  reason?: string;
  origin?: string | null;
}): Promise<{
  delegation: CombatDelegationDto;
  fallbackExecuted?: boolean;
  newRevision?: number;
}> {
  await requireActiveGmOnSession(params.userId, params.campaignId, params.sessionId);

  // Fallback Motor Local (1 turno): executa playAiUnitTurn sem revogar a delegação
  if (params.action === "fallback_local_turn") {
    const [delRow] = await db
      .select()
      .from(gmCopilotCombatDelegation)
      .where(
        and(
          eq(gmCopilotCombatDelegation.id, params.delegationId),
          eq(gmCopilotCombatDelegation.sessionId, params.sessionId),
          eq(gmCopilotCombatDelegation.campaignId, params.campaignId),
        ),
      );
    if (!delRow) throw new GmCampaignError("Delegação não encontrada.", 404);

    const [sess] = await db
      .select()
      .from(gmSession)
      .where(eq(gmSession.id, params.sessionId));
    if (!sess || sess.phase !== "combat" || sess.activeRunId !== delRow.encounterRunId) {
      throw new GmCampaignError("Sessão não está em combate ativo para este encontro.", 409);
    }

    const [runRow] = await db
      .select()
      .from(gmEncounterRun)
      .where(eq(gmEncounterRun.id, delRow.encounterRunId));
    if (!runRow) throw new GmCampaignError("Encontro não encontrado.", 404);
    assertNoSnaMesaWritePolicy(runRow.data,sess.revision);
    if (runRow.data.combat.pendingAoo) {
      throw new GmCampaignError(
        "Há um Ataque de Oportunidade pendente; resolva-o ou assuma manual antes do fallback.",
        409,
      );
    }
    const actor = currentActor(runRow.data.combat);
    if (actor.ownerId) {
      throw new GmCampaignError(
        "Não é possível executar fallback de motor local no turno de um herói de jogador.",
        400,
      );
    }

    const exec = await executeGmSessionCommand(
      params.userId,
      params.campaignId,
      params.sessionId,
      {
        expectedRevision: sess.revision,
        idempotencyKey: `delfb-${delRow.id.slice(0, 12)}-${sess.revision}-${randomUUID().slice(0, 8)}`,
        command: { type: "ai_play_unit_turn", actorId: actor.id },
      },
    );

    // Registra log privado do Mestre informando fallback sem revogar o contrato
    await db.transaction(async (tx) => {
      await appendGmSessionEventTx(tx, {
        campaignId: params.campaignId,
        sessionId: params.sessionId,
        visibility: "gm-secret",
        kind: "system",
        actorUserId: params.userId,
        summary: `[Mestre · Delegação] Fallback Motor Local executado por 1 turno para ${actor.name} (delegação preservada).`,
        payload: {
          source: "copilot_delegation",
          event: "fallback_local_turn",
          delegationId: delRow.id,
          combatantId: actor.id,
        },
      });
    });

    await writeCopilotAuditLog({
      correlationId: randomUUID(),
      userId: params.userId,
      clientId: "dvinte-web-ui",
      campaignId: params.campaignId,
      action: "web.delegation.fallback_local_turn",
      origin: params.origin ?? null,
      resourceId: delRow.id,
      outcome: "ok",
    });

    const [freshRow] = await db
      .select()
      .from(gmCopilotCombatDelegation)
      .where(eq(gmCopilotCombatDelegation.id, delRow.id));

    return {
      delegation: rowToDelegationDto(freshRow ?? delRow),
      fallbackExecuted: true,
      newRevision: typeof exec.revision === "number" ? exec.revision : undefined,
    };
  }

  // Demais ações sob lock transacional FOR UPDATE
  if (params.action === "update_directive" && params.directive) {
    assertSafeDirectiveTexts(delegationDirectiveSchema.parse(params.directive));
  }

  const updated = await db.transaction(async (tx) => {
    const [sess] = await tx
      .select()
      .from(gmSession)
      .where(
        and(
          eq(gmSession.id, params.sessionId),
          eq(gmSession.campaignId, params.campaignId),
        ),
      )
      .for("update");
    if (!sess) throw new GmCampaignError("Sessão não encontrada.", 404);

    // Resume/edit can create a new active delegation while a public policy
    // is established; revocation/pause must always remain available.
    if((params.action==="resume"||params.action==="update_directive")&&sess.activeRunId){
      const [activeRun]=await tx.select().from(gmEncounterRun)
       .where(and(eq(gmEncounterRun.id,sess.activeRunId),eq(gmEncounterRun.sessionId,sess.id))).for("update");
      if(activeRun)assertNoSnaMesaWritePolicy(activeRun.data,sess.revision);
    }

    const [delRow] = await tx
      .select()
      .from(gmCopilotCombatDelegation)
      .where(
        and(
          eq(gmCopilotCombatDelegation.id, params.delegationId),
          eq(gmCopilotCombatDelegation.sessionId, params.sessionId),
          eq(gmCopilotCombatDelegation.campaignId, params.campaignId),
        ),
      )
      .for("update");
    if (!delRow) throw new GmCampaignError("Delegação não encontrada.", 404);

    const now = new Date();
    let nextStatus: GmCopilotDelegationStatus = delRow.status;
    let nextPauseReason: string | null = delRow.pauseReason;
    let nextCombatants = [...delRow.delegatedCombatantIds];
    let nextDirective = delRow.directiveJson;
    let revokedAt = delRow.revokedAt;
    let eventSummary = "";

    if (params.action === "pause") {
      if (delRow.status !== "active" && delRow.status !== "paused_for_gm") {
        throw new GmCampaignError("Esta delegação já está encerrada.", 409);
      }
      nextStatus = "paused_for_gm";
      nextPauseReason = params.reason?.trim() || "Pausada manualmente pelo Mestre.";
      eventSummary = `[Mestre · Delegação] Pausada (${nextPauseReason}).`;
    } else if (params.action === "resume") {
      if (delRow.status !== "paused_for_gm" && delRow.status !== "active") {
        throw new GmCampaignError("Esta delegação não pode ser retomada.", 409);
      }
      if (delRow.expiresAt.getTime() <= now.getTime()) {
        throw new GmCampaignError("Esta delegação expirou; crie uma nova.", 409);
      }
      if (sess.phase === "closed" || sess.activeRunId !== delRow.encounterRunId) {
        throw new GmCampaignError("O encontro desta delegação não está mais ativo.", 409);
      }
      nextStatus = "active";
      nextPauseReason = null;
      eventSummary = "[Mestre · Delegação] Retomada pelo Mestre.";
    } else if (params.action === "revoke") {
      nextStatus = "revoked";
      revokedAt = now;
      nextPauseReason = params.reason?.trim() || "Revogada manualmente pelo Mestre.";
      eventSummary = "[Mestre · Delegação] Revogada imediatamente — controle devolvido ao Mestre.";
    } else if (params.action === "remove_combatant") {
      if (!params.combatantId) {
        throw new GmCampaignError("Informe combatantId para assumir manual.", 400);
      }
      nextCombatants = nextCombatants.filter((id) => id !== params.combatantId);
      if (nextCombatants.length === 0) {
        nextStatus = "revoked";
        revokedAt = now;
        nextPauseReason = "Todos os combatentes delegados foram reassumidos manualmente.";
        eventSummary =
          "[Mestre · Delegação] Último combatente reassumido manualmente; delegação revogada.";
      } else {
        eventSummary = `[Mestre · Delegação] Combatente ${params.combatantId} reassumido manualmente pelo Mestre.`;
      }
    } else if (params.action === "update_directive") {
      if (delRow.status !== "active" && delRow.status !== "paused_for_gm") {
        throw new GmCampaignError("Não é possível editar uma delegação encerrada.", 409);
      }
      if (params.delegatedCombatantIds) {
        const [runRow] = await tx
          .select()
          .from(gmEncounterRun)
          .where(eq(gmEncounterRun.id, delRow.encounterRunId));
        if (!runRow) throw new GmCampaignError("Encontro não encontrado.", 404);
        const validation = validateDelegatedCombatants(
          runRow.data.combat.combatants,
          params.delegatedCombatantIds,
        );
        if (!validation.ok) {
          throw new GmCampaignError(`${validation.code}: ${validation.message}`, 400);
        }
        nextCombatants = validation.ids;
      }
      if (params.directive) {
        nextDirective = delegationDirectiveSchema.parse(params.directive) as unknown as Record<
          string,
          unknown
        >;
      }
      eventSummary = "[Mestre · Delegação] Diretivas/combatentes atualizados pelo Mestre.";
    }

    const [saved] = await tx
      .update(gmCopilotCombatDelegation)
      .set({
        status: nextStatus,
        pauseReason: nextPauseReason,
        delegatedCombatantIds: nextCombatants,
        directiveJson: nextDirective,
        revokedAt,
        updatedAt: now,
      })
      .where(eq(gmCopilotCombatDelegation.id, delRow.id))
      .returning();

    if (eventSummary) {
      await appendGmSessionEventTx(tx, {
        campaignId: params.campaignId,
        sessionId: params.sessionId,
        visibility: "gm-secret",
        kind: "system",
        actorUserId: params.userId,
        summary: eventSummary,
        payload: {
          source: "copilot_delegation",
          event: params.action,
          delegationId: delRow.id,
          status: nextStatus,
          ...(params.combatantId ? { combatantId: params.combatantId } : {}),
        },
      });
    }

    return rowToDelegationDto(saved!, now.getTime());
  });

  await writeCopilotAuditLog({
    correlationId: randomUUID(),
    userId: params.userId,
    clientId: "dvinte-web-ui",
    campaignId: params.campaignId,
    action: `web.delegation.${params.action}`,
    origin: params.origin ?? null,
    resourceId: updated.id,
    outcome: "ok",
  });

  return { delegation: updated };
}

// =========================================================================
// Execução MCP (Fatia 3C) — Contexto de Turno e Execução Transacional Legal
// =========================================================================

export async function getDelegatedTurnContextForMcp(
  principal: VerifiedMcpPrincipal,
  input: {
    campaignId: string;
    sessionId: string;
    encounterRunId: string;
  },
): Promise<Record<string, unknown>> {
  if (!isMcpDelegatedCombatEnabled()) {
    throw new McpAuthzError(
      "Condução delegada de encontros está desligada neste ambiente (MCP_DELEGATED_COMBAT_ENABLED).",
      "DELEGATED_COMBAT_DISABLED",
      503,
    );
  }

  await requireAuthorizedCampaignGrant(
    principal,
    input.campaignId,
    "session:combat:delegate",
    "read",
  );
  await assertLiveSessionReadEnabled(input.campaignId, input.sessionId);

  const [sess] = await db
    .select()
    .from(gmSession)
    .where(
      and(
        eq(gmSession.id, input.sessionId),
        eq(gmSession.campaignId, input.campaignId),
      ),
    );
  if (!sess) {
    throw new GmCampaignError("Sessão não encontrada nesta campanha.", 404);
  }

  const [runRow] = await db
    .select()
    .from(gmEncounterRun)
    .where(
      and(
        eq(gmEncounterRun.id, input.encounterRunId),
        eq(gmEncounterRun.sessionId, sess.id),
        eq(gmEncounterRun.campaignId, input.campaignId),
      ),
    );
  if (!runRow) {
    throw new GmCampaignError("Encontro (encounterRunId) não encontrado nesta sessão.", 404);
  }

  let delRow: typeof gmCopilotCombatDelegation.$inferSelect | undefined;
  try {
    const [row] = await db
      .select()
      .from(gmCopilotCombatDelegation)
      .where(
        and(
          eq(gmCopilotCombatDelegation.encounterRunId, runRow.id),
          eq(gmCopilotCombatDelegation.sessionId, sess.id),
          eq(gmCopilotCombatDelegation.campaignId, input.campaignId),
        ),
      )
      .orderBy(desc(gmCopilotCombatDelegation.createdAt))
      .limit(1);
    delRow = row;
  } catch (err) {
    if (isMissingRelationError(err)) {
      throw new McpAuthzError(
        "Condução delegada pendente de migração.",
        "DELEGATED_COMBAT_DISABLED",
        503,
      );
    }
    throw err;
  }

  if (!delRow) {
    throw new McpAuthzError(
      "Nenhuma delegação de encontro foi ativada pelo Mestre para este encounterRunId.",
      "SESSION_COPILOT_DISABLED",
      403,
    );
  }
  if (delRow.allowedClientId !== principal.clientId) {
    throw new McpAuthzError(
      "Esta delegação está vinculada a outro cliente OAuth autorizado pelo Mestre.",
      "GRANT_NOT_FOUND",
      403,
    );
  }

  const nowMs = Date.now();
  const dto = rowToDelegationDto(delRow, nowMs);
  const combat = runRow.data.combat;
  const active = combat.initiative.length > 0 ? currentActor(combat) : null;
  const pendingAoo = combat.pendingAoo ?? null;

  const base = {
    ok: true,
    untrustedDataNotice: UNTRUSTED_DATA_NOTICE,
    campaignId: input.campaignId,
    sessionId: sess.id,
    encounterRunId: runRow.id,
    delegationId: dto.id,
    delegationStatus: dto.status,
    pauseReason: dto.pauseReason,
    sessionPhase: sess.phase,
    revision: sess.revision,
    round: combat.round,
    turnIndex: combat.turnIndex,
    combatStatus: combat.status,
    delegatedCombatantIds: dto.delegatedCombatantIds,
    aooPolicy: dto.directive.aooPolicy,
    visibilityPolicy: dto.directive.visibilityPolicy,
    isPendingAoo: Boolean(pendingAoo),
    activeActorId: pendingAoo ? pendingAoo.reactorId : (active?.id ?? null),
    activeActorName: pendingAoo
      ? (combat.combatants.find((c) => c.id === pendingAoo.reactorId)?.name ??
        pendingAoo.reactorId)
      : (active?.name ?? null),
  };

  if (
    sess.phase !== "combat" ||
    sess.activeRunId !== runRow.id ||
    combat.status !== "active" ||
    dto.status !== "active"
  ) {
    return {
      ...base,
      waitingForDelegatedActor: false,
      waitingForDelegatedRoll: false,
      pendingRolls: [],
      legalActions: [],
      instructions:
        dto.status === "paused_for_gm"
          ? `Delegação pausada aguardando o Mestre (${dto.pauseReason ?? "gatilho acionado"}). Não execute ações.`
          : sess.phase === "paused"
            ? "Sessão pausada pelo Mestre. Aguarde retomada sem tentar agir."
            : `Delegação/encontro não está ativo (${dto.status} / fase ${sess.phase}).`,
    };
  }

  // Rolagens interativas pendentes (iniciativa, saves, estabilização etc.)
  const allPendingRolls = combat.interactiveRolls?.pending ?? [];
  const delegatedPendingRolls = allPendingRolls
    .filter((req) => {
      if (req.status !== "pending") return false;
      const c = combat.combatants.find((u) => u.id === req.actorId);
      return Boolean(c && !c.ownerId && dto.delegatedCombatantIds.includes(c.id));
    })
    .map((req) => ({
      rollRequestId: req.id,
      kind: req.kind,
      actorId: req.actorId,
      actorName: req.actorName,
      title: req.title,
      narrative: req.narrative,
      dieSides: req.dieSides,
      dieLabel: req.dieSides === 100 ? "d%" : "d20",
      bonus: req.bonus,
      dc: req.dc ?? null,
      deadlineAtMs: req.deadlineAtMs ?? null,
      version: req.version,
    }));

  if (hasBlockingPendingRolls(combat)) {
    if (delegatedPendingRolls.length > 0) {
      return {
        ...base,
        waitingForDelegatedActor: false,
        waitingForDelegatedRoll: true,
        interactiveRollsPhase: combat.interactiveRolls?.phase ?? "combat",
        pendingRolls: delegatedPendingRolls,
        blockingPendingRollsCount: allPendingRolls.length,
        legalActions: [],
        instructions:
          "Há rolagem(ns) interativa(s) pendente(s) para combatente(s) delegado(s). Use resolve_pending_roll informando rollRequestId, expectedRevision e idempotencyKey. O motor DVinte realiza o RNG canônico.",
      };
    }
    return {
      ...base,
      waitingForDelegatedActor: false,
      waitingForDelegatedRoll: false,
      interactiveRollsPhase: combat.interactiveRolls?.phase ?? "combat",
      pendingRolls: [],
      blockingPendingRollsCount: allPendingRolls.length,
      legalActions: [],
      instructions:
        "Combate aguardando rolagens interativas de jogadores ou do Mestre. Nunca tente rolar dados de heróis de jogadores.",
    };
  }

  const actingId = pendingAoo ? pendingAoo.reactorId : active?.id;
  const actingCombatant = actingId
    ? combat.combatants.find((c) => c.id === actingId)
    : undefined;

  const canActNow = Boolean(
    actingCombatant &&
      !actingCombatant.ownerId &&
      dto.delegatedCombatantIds.includes(actingCombatant.id) &&
      (!pendingAoo || dto.directive.aooPolicy === "copilot_prompt"),
  );

  if (!canActNow || !actingCombatant) {
    return {
      ...base,
      waitingForDelegatedActor: false,
      waitingForDelegatedRoll: false,
      pendingRolls: [],
      legalActions: [],
      instructions:
        "Ainda não é turno de um combatente delegado. Aguarde jogadores ou o Mestre concluírem o turno atual.",
    };
  }

  const turnState = dto.turnState;
  const actionsUsedThisTurn =
    turnState &&
    turnState.round === combat.round &&
    turnState.turnIndex === combat.turnIndex &&
    turnState.actorId === actingCombatant.id
      ? turnState.actionsCount
      : 0;

  const perception = buildDelegatedPerceptionProjection({
    run: runRow.data,
    actor: actingCombatant,
    visibilityPolicy: dto.directive.visibilityPolicy,
    doors: runRow.data.customVisual?.doors,
  });

  const rawLegal = getLegalActions(combat, actingCombatant.id);
  const filteredLegal = filterLegalActionsByPerception(
    rawLegal,
    actingCombatant.id,
    perception,
  );

  const legalActions = filteredLegal.map((action) => ({
    actionKey: computeLegalActionKey(action),
    type: action.type,
    description: describeLegalAction(action, combat.combatants),
    action,
  }));

  const remainingSlots = actingCombatant.spellSlots
    .filter((s) => s.remaining > 0)
    .map((s) => ({ level: s.level, remaining: s.remaining, max: s.max }));

  return {
    ...base,
    waitingForDelegatedActor: true,
    actionsUsedThisTurn,
    maxActionsPerTurn: dto.directive.maxActionsPerTurn,
    globalGoal: dto.directive.globalGoal,
    combatantDirective: dto.directive.combatantDirectives[actingCombatant.id] ?? null,
    pendingAoo: pendingAoo
      ? {
          reactorId: pendingAoo.reactorId,
          moverId: pendingAoo.moverId,
          moverName:
            combat.combatants.find((c) => c.id === pendingAoo.moverId)?.name ??
            pendingAoo.moverId,
          reason: pendingAoo.reason,
        }
      : null,
    selfSheet: {
      id: actingCombatant.id,
      name: actingCombatant.name,
      team: actingCombatant.team,
      hp: actingCombatant.hp,
      maxHp: actingCombatant.maxHp,
      tempHp: actingCombatant.tempHp ?? 0,
      ac: publicAc(actingCombatant, combat),
      position: actingCombatant.position,
      size: actingCombatant.size,
      speed: actingCombatant.speed,
      reachFeet: actingCombatant.reachFeet,
      conditions: actingCombatant.conditions,
      aooRemaining: actingCombatant.aooRemaining,
      usedStandard: actingCombatant.usedStandard,
      usedMove: actingCombatant.usedMove,
      fiveFootStepUsed: actingCombatant.fiveFootStepUsed,
      remainingSpellSlots: remainingSlots,
      preparedSpells: actingCombatant.spells
        .filter((s) => s.remaining > 0)
        .map((s) => ({ spellId: s.id, remaining: s.remaining })),
      consumables: (actingCombatant.consumableInstances ?? [])
        .filter((i) => i.charges > 0)
        .map((i) => ({
          instanceId: i.instanceId ?? i.itemId,
          name: i.namePt,
          charges: i.charges,
        })),
    },
    perceivedCombatants: perception.combatants,
    asciiBoard: perception.asciiBoard,
    boardLegend: perception.boardLegend,
    legalActions,
    instructions:
      "Escolha EXATAMENTE uma ação presente em legalActions (informando actionKey ou o objeto action idêntico) e envie em execute_delegated_combat_action com expectedRevision e idempotencyKey. O motor DVinte resolve todos os dados e regras.",
  };
}

export async function executeDelegatedCombatActionForMcp(
  principal: VerifiedMcpPrincipal,
  input: {
    campaignId: string;
    sessionId: string;
    encounterRunId: string;
    combatantId: string;
    expectedRevision: number;
    idempotencyKey: string;
    actionKey?: string;
    action?: CombatAction;
    tacticalNotePrivate?: string;
  },
): Promise<{ replay: boolean; payload: Record<string, unknown> }> {
  if (!isMcpDelegatedCombatEnabled()) {
    throw new McpAuthzError(
      "Condução delegada de encontros está desligada neste ambiente (MCP_DELEGATED_COMBAT_ENABLED).",
      "DELEGATED_COMBAT_DISABLED",
      503,
    );
  }

  if (input.tacticalNotePrivate) {
    const problem = assertSafeNarrativeString(
      input.tacticalNotePrivate,
      "tacticalNotePrivate",
    );
    if (problem) {
      throw new McpDomainValidationError("UNSAFE_TEXT", problem);
    }
  }

  const payloadHash = hashPayload({
    sessionId: input.sessionId,
    encounterRunId: input.encounterRunId,
    combatantId: input.combatantId,
    expectedRevision: input.expectedRevision,
    actionKey: input.actionKey ?? null,
    action: input.action ?? null,
    tacticalNotePrivate: input.tacticalNotePrivate ?? null,
  });

  const writeResult = await runAuthorizedIdempotentWriteTx({
    principal,
    campaignId: input.campaignId,
    requiredScope: "session:combat:delegate",
    operation: "execute_delegated_combat_action",
    auditAction: "mcp.write.execute_delegated_combat_action",
    idempotencyKey: input.idempotencyKey,
    payloadHash,
    execute: async (tx, grant) => {
      const now = new Date();
      const nowIso = now.toISOString();

      // 1) Verifica toggle ao vivo da sessão dentro da transação
      const [cfgRow] = await tx
        .select()
        .from(gmSessionCopilotConfig)
        .where(
          and(
            eq(gmSessionCopilotConfig.sessionId, input.sessionId),
            eq(gmSessionCopilotConfig.campaignId, grant.campaignId),
          ),
        );
      const liveReadActive =
        Boolean(cfgRow?.readEnabled) &&
        (!cfgRow?.expiresAt || cfgRow.expiresAt.getTime() > now.getTime());
      if (!liveReadActive) {
        throw new McpAuthzError(
          "Copiloto ao vivo está desligado nesta sessão.",
          "SESSION_COPILOT_DISABLED",
          403,
        );
      }

      // 2) Lock ordenado: gm_session -> gm_encounter_run -> gm_copilot_combat_delegation
      const [sess] = await tx
        .select()
        .from(gmSession)
        .where(
          and(
            eq(gmSession.id, input.sessionId),
            eq(gmSession.campaignId, grant.campaignId),
          ),
        )
        .for("update");
      if (!sess) {
        throw new GmCampaignError("Sessão não encontrada nesta campanha.", 404);
      }

      if (sess.phase === "paused") {
        throw new McpDomainValidationError(
          "SESSION_PAUSED",
          `Sessão pausada pelo Mestre${sess.pausedReason ? ` (${sess.pausedReason})` : ""}. Nenhuma ação delegada pode ser executada enquanto pausada.`,
          { currentRevision: sess.revision, phase: sess.phase },
        );
      }
      if (sess.phase !== "combat") {
        throw new GmCampaignError(
          `Sessão está em fase "${sess.phase}" (não está em combate ativo).`,
          409,
          sess.revision,
        );
      }
      if (sess.activeRunId !== input.encounterRunId) {
        throw new GmCampaignError(
          "encounterRunId não corresponde ao encontro ativo nesta sessão.",
          409,
          sess.revision,
        );
      }
      if (sess.revision !== input.expectedRevision) {
        throw new GmCampaignError(
          `A mesa avançou para a revisão ${sess.revision}. Chame get_delegated_turn_context antes de agir.`,
          409,
          sess.revision,
        );
      }

      const [runRow] = await tx
        .select()
        .from(gmEncounterRun)
        .where(
          and(
            eq(gmEncounterRun.id, input.encounterRunId),
            eq(gmEncounterRun.sessionId, sess.id),
          ),
        )
        .for("update");
      if (!runRow || runRow.status === "finished" || runRow.data.combat.status !== "active") {
        throw new GmCampaignError("Este encontro já foi encerrado.", 409, sess.revision);
      }
      assertNoSnaMesaWritePolicy(runRow.data,sess.revision);

      const [delRow] = await tx
        .select()
        .from(gmCopilotCombatDelegation)
        .where(
          and(
            eq(gmCopilotCombatDelegation.encounterRunId, runRow.id),
            eq(gmCopilotCombatDelegation.sessionId, sess.id),
            eq(gmCopilotCombatDelegation.campaignId, grant.campaignId),
          ),
        )
        .orderBy(desc(gmCopilotCombatDelegation.createdAt))
        .limit(1)
        .for("update");

      if (!delRow) {
        throw new McpAuthzError(
          "Nenhuma delegação ativa encontrada para este encontro.",
          "SESSION_COPILOT_DISABLED",
          403,
        );
      }
      if (delRow.allowedClientId !== principal.clientId) {
        throw new McpAuthzError(
          "Esta delegação pertence a outro cliente OAuth.",
          "GRANT_NOT_FOUND",
          403,
        );
      }
      if (delRow.status === "paused_for_gm") {
        throw new McpDomainValidationError(
          "DELEGATION_PAUSED",
          `Delegação pausada aguardando decisão do Mestre${delRow.pauseReason ? `: ${delRow.pauseReason}` : "."}`,
          { delegationStatus: delRow.status, pauseReason: delRow.pauseReason },
        );
      }
      if (delRow.status !== "active") {
        throw new McpDomainValidationError(
          "DELEGATION_INACTIVE",
          `Delegação não está ativa (status atual: ${delRow.status}).`,
          { delegationStatus: delRow.status },
        );
      }
      if (delRow.expiresAt.getTime() <= now.getTime()) {
        await tx
          .update(gmCopilotCombatDelegation)
          .set({ status: "expired", updatedAt: now })
          .where(eq(gmCopilotCombatDelegation.id, delRow.id));
        throw new McpDomainValidationError(
          "DELEGATION_EXPIRED",
          "O prazo da delegação deste encontro expirou.",
          { delegationStatus: "expired" },
        );
      }
      if (!delRow.delegatedCombatantIds.includes(input.combatantId)) {
        throw new McpDomainValidationError(
          "COMBATANT_NOT_DELEGATED",
          `O combatente "${input.combatantId}" não está autorizado neste contrato de delegação.`,
        );
      }

      const directive = delegationDirectiveSchema.parse(delRow.directiveJson);
      const run: GmEncounterRunData = structuredClone(runRow.data);
      const combatant = run.combat.combatants.find((c) => c.id === input.combatantId);
      if (!combatant) {
        throw new McpDomainValidationError(
          "COMBATANT_NOT_FOUND",
          `Combatente "${input.combatantId}" não existe no combate.`,
        );
      }
      // Invariante inviolável: herói de jogador NUNCA pode ser controlado via delegação
      if (combatant.ownerId) {
        throw new McpDomainValidationError(
          "PLAYER_HERO_DELEGATION_FORBIDDEN",
          `Herói de jogador "${combatant.name}" nunca pode ser controlado pelo Copiloto.`,
        );
      }

      // 3) Verifica se é exatamente o turno (ou AoO opt-in) do combatente
      const pendingAoo = run.combat.pendingAoo;
      if (pendingAoo) {
        if (pendingAoo.reactorId !== combatant.id) {
          throw new McpDomainValidationError(
            "NOT_COMBATANT_TURN",
            `Há um Ataque de Oportunidade pendente de outro combatente (${pendingAoo.reactorId}).`,
            { currentRevision: sess.revision },
          );
        }
        if (directive.aooPolicy !== "copilot_prompt") {
          throw new McpDomainValidationError(
            "AOO_AUTO_ENGINE",
            'A política aooPolicy está em "auto_engine"; o motor resolve AoOs automaticamente.',
            { currentRevision: sess.revision },
          );
        }
      } else {
        const current = currentActor(run.combat);
        if (current.id !== combatant.id) {
          throw new McpDomainValidationError(
            "NOT_COMBATANT_TURN",
            `Não é o turno de ${combatant.name} (turno atual: ${current.name}).`,
            {
              currentRevision: sess.revision,
              activeActorId: current.id,
              activeActorName: current.name,
            },
          );
        }
      }

      // 4) Trava contra loops no turno (maxActionsPerTurn)
      const prevTurnState = delRow.turnStateJson;
      const sameTurn = Boolean(
        prevTurnState &&
          prevTurnState.round === run.combat.round &&
          prevTurnState.turnIndex === run.combat.turnIndex &&
          prevTurnState.actorId === combatant.id,
      );
      const prevActionsCount = sameTurn ? prevTurnState!.actionsCount : 0;
      if (!pendingAoo && prevActionsCount >= directive.maxActionsPerTurn) {
        throw new McpDomainValidationError(
          "MAX_ACTIONS_PER_TURN_EXCEEDED",
          `Limite de ${directive.maxActionsPerTurn} ações neste turno atingido para ${combatant.name}. Encerre o turno ou aguarde o Mestre.`,
          { actionsUsedThisTurn: prevActionsCount, maxActionsPerTurn: directive.maxActionsPerTurn },
        );
      }

      // 5) Validação estrita contra getLegalActions() + percepção do combatente
      const perception = buildDelegatedPerceptionProjection({
        run,
        actor: combatant,
        visibilityPolicy: directive.visibilityPolicy,
        doors: run.customVisual?.doors,
      });
      const rawLegal = getLegalActions(run.combat, combatant.id);
      const allowedLegal = filterLegalActionsByPerception(
        rawLegal,
        combatant.id,
        perception,
      );
      const matched = matchActionAgainstLegal(allowedLegal, {
        actionKey: input.actionKey,
        action: input.action,
      });
      if (!matched) {
        throw new McpDomainValidationError(
          "ILLEGAL_ACTION",
          "Ação recusada pelo motor do DVinte: não pertence às ações legais atuais do combatente (ou alvo fora de percepção/alcance/recursos). Releia get_delegated_turn_context.",
          {
            currentRevision: sess.revision,
            legalActionCount: allowedLegal.length,
          },
        );
      }

      const [camp] = await tx
        .select({ settings: gmCampaign.settings })
        .from(gmCampaign)
        .where(eq(gmCampaign.id, grant.campaignId));
      const campSettings = camp?.settings;

      const applyOpts: ApplyActionOptions = {
        aooMode: "prompt",
        shouldPromptAoo: (reactor) => {
          if (reactor.team === "party" && reactor.ownerId) return true;
          if (delRow.delegatedCombatantIds.includes(reactor.id)) {
            return directive.aooPolicy === "copilot_prompt";
          }
          return run.unitControl[reactor.id] === "manual";
        },
        revealHpInLog: (target) =>
          target.team === "party" || Boolean(campSettings?.showEnemyHpToPlayers),
        enforceAdjudicatedInvisibility: true,
        getConcealmentPercent: (attacker, target, current) =>
          combatConcealmentForAttack({ ...run, combat: current }, attacker, target, campSettings),
        // Também restringe os alvos secundários de varredura, não apenas o
        // targetId validado pela lista de ações do Copiloto.
        isTargetDetectable: (_attacker, target) => perception.perceivedCombatantIds.has(target.id),
      };

      // 6) Execução determinística exclusiva pelo motor do DVinte
      const prevRound = run.combat.round;
      const prevTurnIndex = run.combat.turnIndex;
      const prevLogLen = run.combat.log.length;
      const actionToRun = matched.matched;

      const applied = resolveCombatActionWithFogBump({
        combat: run.combat,
        action: actionToRun,
        vision: run.vision,
        applyOpts,
      });
      run.combat = applied.combat;

      if (
        run.vision?.stealthedUnits?.[combatant.id] &&
        (actionToRun.type === "attack" ||
          actionToRun.type === "full-attack" ||
          actionToRun.type === "charge" ||
          actionToRun.type === "cast" ||
          actionToRun.type === "grapple-start")
      ) {
        delete run.vision.stealthedUnits[combatant.id];
      }

      const syncedRun = syncRunAooClock(syncRunVisionMemory(run), campSettings, now);
      await tx
        .update(gmEncounterRun)
        .set({ data: syncedRun, updatedAt: now })
        .where(eq(gmEncounterRun.id, runRow.id));
      await syncCombatHeroVitalsTx(tx, grant.campaignId, syncedRun, nowIso);

      const newLogs = syncedRun.combat.log.slice(prevLogLen);
      const actionDescription = describeLegalAction(actionToRun, syncedRun.combat.combatants);
      const publicSummary = newLogs[newLogs.length - 1]?.message;
      if (publicSummary) {
        // Log público padrão do combate — nunca expõe diretivas, notas privadas ou origem MCP
        await appendGmSessionEventTx(tx, {
          campaignId: grant.campaignId,
          sessionId: sess.id,
          visibility: "public",
          kind: "combat",
          actorUserId: principal.userId,
          summary: publicSummary,
        });
      }

      // Log auditável privado do Mestre (gm-secret)
      await appendGmSessionEventTx(tx, {
        campaignId: grant.campaignId,
        sessionId: sess.id,
        visibility: "gm-secret",
        kind: "system",
        actorUserId: principal.userId,
        summary: `[Delegado · ${combatant.name}] ${actionDescription}${
          input.tacticalNotePrivate ? ` — Nota: ${input.tacticalNotePrivate}` : ""
        }`,
        payload: {
          source: "copilot_delegation",
          event: "action_executed",
          delegationId: delRow.id,
          encounterRunId: runRow.id,
          combatantId: combatant.id,
          combatantName: combatant.name,
          actionType: actionToRun.type,
          actionKey: matched.actionKey,
          actionDescription,
          tacticalNotePrivate: input.tacticalNotePrivate ?? null,
          correlationId: principal.correlationId,
          round: syncedRun.combat.round,
          logs: newLogs.map((l) => l.message),
        },
      });

      // 7) Avaliação estritamente PÓS-AÇÃO de stopConditions (NUNCA desfaz a ação resolvida!)
      const existingAck = prevTurnState?.acknowledgedTriggers ?? [];
      const stopEval = evaluateDelegationStopConditions({
        combat: syncedRun.combat,
        directive,
        acknowledgedTriggers: existingAck,
      });

      const nextAck = Array.from(
        new Set([...existingAck, ...stopEval.newlyTriggeredKeys]),
      );
      const turnEnded =
        syncedRun.combat.round !== prevRound ||
        syncedRun.combat.turnIndex !== prevTurnIndex ||
        actionToRun.type === "end-turn";
      const nextTurnState: GmCopilotDelegationTurnState = {
        round: syncedRun.combat.round,
        turnIndex: syncedRun.combat.turnIndex,
        actorId:
          syncedRun.combat.initiative.length > 0
            ? currentActor(syncedRun.combat).id
            : combatant.id,
        actionsCount: turnEnded ? 0 : prevActionsCount + 1,
        acknowledgedTriggers: nextAck,
      };

      let nextDelegationStatus: GmCopilotDelegationStatus = delRow.status;
      let nextPauseReason: string | null = delRow.pauseReason;
      let nextSessionPhase: GmSessionPhase = sess.phase;
      let nextSessionPausedReason: string | null = sess.pausedReason;
      let completedAt: Date | null = delRow.completedAt;

      if (stopEval.shouldComplete) {
        nextDelegationStatus = "completed";
        completedAt = now;
        nextPauseReason = null;
      } else if (stopEval.triggered) {
        nextDelegationStatus = "paused_for_gm";
        nextPauseReason = stopEval.reasons.join(" ");
        await appendGmSessionEventTx(tx, {
          campaignId: grant.campaignId,
          sessionId: sess.id,
          visibility: "gm-secret",
          kind: "system",
          actorUserId: principal.userId,
          summary: `[Alerta · Delegação pausada] ${nextPauseReason}${
            stopEval.pauseSession ? " (Sessão pausada conforme gatilho crítico)" : ""
          }`,
          payload: {
            source: "copilot_delegation",
            event: "stop_condition_triggered",
            delegationId: delRow.id,
            reasons: stopEval.reasons,
            pauseSession: stopEval.pauseSession,
          },
        });
        if (stopEval.pauseSession) {
          nextSessionPhase = "paused";
          nextSessionPausedReason = `Gatilho de delegação: ${nextPauseReason}`;
        }
      }

      await tx
        .update(gmCopilotCombatDelegation)
        .set({
          status: nextDelegationStatus,
          pauseReason: nextPauseReason,
          turnStateJson: nextTurnState,
          completedAt,
          updatedAt: now,
        })
        .where(eq(gmCopilotCombatDelegation.id, delRow.id));

      const nextRevision = sess.revision + 1;
      await tx
        .update(gmSession)
        .set({
          phase: nextSessionPhase,
          pausedReason: nextSessionPausedReason,
          revision: nextRevision,
          updatedAt: now,
        })
        .where(eq(gmSession.id, sess.id));

      // Recibo também na tabela gm_command da sessão
      const receipt: Record<string, unknown> = {
        revision: nextRevision,
        delegationId: delRow.id,
        combatantId: combatant.id,
        actionType: actionToRun.type,
        actionKey: matched.actionKey,
        bumped: applied.bumped,
      };
      await tx.insert(gmCommand).values({
        id: randomUUID(),
        campaignId: grant.campaignId,
        sessionId: sess.id,
        actorId: principal.userId,
        idempotencyKey: `copdel-${input.idempotencyKey}`.slice(0, 120),
        payloadHash,
        resultingRevision: nextRevision,
        receipt,
        createdAt: now,
      });

      // Próximas ações legais se ainda for o turno do mesmo combatente e delegação seguir ativa
      let nextLegalActions: Array<{
        actionKey: string;
        type: string;
        description: string;
        action: CombatAction;
      }> = [];
      const stillSameTurn =
        nextDelegationStatus === "active" &&
        nextSessionPhase === "combat" &&
        syncedRun.combat.status === "active" &&
        !syncedRun.combat.pendingAoo &&
        syncedRun.combat.initiative.length > 0 &&
        currentActor(syncedRun.combat).id === combatant.id;

      if (stillSameTurn && nextTurnState.actionsCount < directive.maxActionsPerTurn) {
        const updatedActor = syncedRun.combat.combatants.find((c) => c.id === combatant.id);
        if (updatedActor) {
          const nextPerc = buildDelegatedPerceptionProjection({
            run: syncedRun,
            actor: updatedActor,
            visibilityPolicy: directive.visibilityPolicy,
            doors: syncedRun.customVisual?.doors,
          });
          const nextAllowed = filterLegalActionsByPerception(
            getLegalActions(syncedRun.combat, updatedActor.id),
            updatedActor.id,
            nextPerc,
          );
          nextLegalActions = nextAllowed.map((a) => ({
            actionKey: computeLegalActionKey(a),
            type: a.type,
            description: describeLegalAction(a, syncedRun.combat.combatants),
            action: a,
          }));
        }
      }

      const nextActiveActor =
        syncedRun.combat.initiative.length > 0
          ? currentActor(syncedRun.combat)
          : null;

      return {
        resourceId: delRow.id,
        payload: {
          ok: true,
          executedByEngine: true,
          campaignId: grant.campaignId,
          sessionId: sess.id,
          encounterRunId: runRow.id,
          delegationId: delRow.id,
          combatantId: combatant.id,
          combatantName: combatant.name,
          actionExecuted: {
            actionKey: matched.actionKey,
            type: actionToRun.type,
            description: actionDescription,
          },
          logs: newLogs.map((l) => ({
            type: l.type,
            message: l.message,
            ...(l.dealt !== undefined ? { dealt: l.dealt } : {}),
            ...(l.total !== undefined ? { total: l.total } : {}),
            ...(l.natural !== undefined ? { natural: l.natural } : {}),
          })),
          bumped: applied.bumped,
          ...(applied.bumpedEnemyName ? { bumpedEnemyName: applied.bumpedEnemyName } : {}),
          pendingAoo: syncedRun.combat.pendingAoo
            ? {
                reactorId: syncedRun.combat.pendingAoo.reactorId,
                moverId: syncedRun.combat.pendingAoo.moverId,
                reason: syncedRun.combat.pendingAoo.reason,
              }
            : null,
          newRevision: nextRevision,
          round: syncedRun.combat.round,
          turnIndex: syncedRun.combat.turnIndex,
          turnEnded,
          activeActorId: nextActiveActor?.id ?? null,
          activeActorName: nextActiveActor?.name ?? null,
          combatStatus: syncedRun.combat.status,
          delegationStatus: nextDelegationStatus,
          pauseReason: nextPauseReason,
          sessionPaused: nextSessionPhase === "paused",
          actionsUsedThisTurn: nextTurnState.actionsCount,
          maxActionsPerTurn: directive.maxActionsPerTurn,
          nextLegalActions,
        },
      };
    },
  });

  return writeResult;
}

/**
 * Resolve uma rolagem interativa pendente (iniciativa, save, estabilização etc.)
 * exclusivamente para um combatente não-jogador explicitamente delegado neste encontro.
 * Nunca permite sequestrar a rolagem de um jogador presente nem injetar valores de dado.
 */
export async function resolvePendingRollForMcp(
  principal: VerifiedMcpPrincipal,
  input: {
    campaignId: string;
    sessionId: string;
    encounterRunId: string;
    rollRequestId: string;
    expectedRevision: number;
    expectedRollVersion?: number;
    idempotencyKey: string;
  },
): Promise<{ replay: boolean; payload: Record<string, unknown> }> {
  if (!isMcpDelegatedCombatEnabled()) {
    throw new McpAuthzError(
      "Condução delegada de encontros está desligada neste ambiente (MCP_DELEGATED_COMBAT_ENABLED).",
      "DELEGATED_COMBAT_DISABLED",
      503,
    );
  }

  const payloadHash = hashPayload({
    sessionId: input.sessionId,
    encounterRunId: input.encounterRunId,
    rollRequestId: input.rollRequestId,
    expectedRevision: input.expectedRevision,
    expectedRollVersion: input.expectedRollVersion ?? null,
  });

  return runAuthorizedIdempotentWriteTx<Record<string, unknown>>({
    principal,
    campaignId: input.campaignId,
    requiredScope: "session:combat:delegate",
    operation: "resolve_pending_roll",
    auditAction: "mcp.write.resolve_pending_roll",
    idempotencyKey: input.idempotencyKey,
    payloadHash,
    execute: async (tx, grant) => {
      const now = new Date();
      const nowIso = now.toISOString();

      const [cfgRow] = await tx
        .select()
        .from(gmSessionCopilotConfig)
        .where(
          and(
            eq(gmSessionCopilotConfig.sessionId, input.sessionId),
            eq(gmSessionCopilotConfig.campaignId, grant.campaignId),
          ),
        );
      const liveReadActive =
        Boolean(cfgRow?.readEnabled) &&
        (!cfgRow?.expiresAt || cfgRow.expiresAt.getTime() > now.getTime());
      if (!liveReadActive) {
        throw new McpAuthzError(
          "Copiloto ao vivo está desligado nesta sessão.",
          "SESSION_COPILOT_DISABLED",
          403,
        );
      }

      const [sess] = await tx
        .select()
        .from(gmSession)
        .where(
          and(
            eq(gmSession.id, input.sessionId),
            eq(gmSession.campaignId, grant.campaignId),
          ),
        )
        .for("update");
      if (!sess) {
        throw new GmCampaignError("Sessão não encontrada nesta campanha.", 404);
      }
      if (sess.phase === "paused") {
        throw new McpDomainValidationError(
          "SESSION_PAUSED",
          "Sessão pausada pelo Mestre. Nenhuma rolagem delegada pode ser resolvida enquanto pausada.",
          { currentRevision: sess.revision, phase: sess.phase },
        );
      }
      if (sess.phase !== "combat") {
        throw new GmCampaignError(
          `Sessão está em fase "${sess.phase}" (não está em combate ativo).`,
          409,
          sess.revision,
        );
      }
      if (sess.activeRunId !== input.encounterRunId) {
        throw new GmCampaignError(
          "encounterRunId não corresponde ao encontro ativo nesta sessão.",
          409,
          sess.revision,
        );
      }
      if (sess.revision !== input.expectedRevision) {
        throw new GmCampaignError(
          `A mesa avançou para a revisão ${sess.revision}. Chame get_delegated_turn_context antes de agir.`,
          409,
          sess.revision,
        );
      }

      const [runRow] = await tx
        .select()
        .from(gmEncounterRun)
        .where(
          and(
            eq(gmEncounterRun.id, input.encounterRunId),
            eq(gmEncounterRun.sessionId, sess.id),
          ),
        )
        .for("update");
      if (!runRow || runRow.status === "finished" || runRow.data.combat.status !== "active") {
        throw new GmCampaignError("Este encontro já foi encerrado.", 409, sess.revision);
      }
      assertNoSnaMesaWritePolicy(runRow.data,sess.revision);

      const [delRow] = await tx
        .select()
        .from(gmCopilotCombatDelegation)
        .where(
          and(
            eq(gmCopilotCombatDelegation.encounterRunId, runRow.id),
            eq(gmCopilotCombatDelegation.sessionId, sess.id),
            eq(gmCopilotCombatDelegation.campaignId, grant.campaignId),
          ),
        )
        .orderBy(desc(gmCopilotCombatDelegation.createdAt))
        .limit(1)
        .for("update");

      if (!delRow) {
        throw new McpAuthzError(
          "Nenhuma delegação ativa encontrada para este encontro.",
          "SESSION_COPILOT_DISABLED",
          403,
        );
      }
      if (delRow.allowedClientId !== principal.clientId) {
        throw new McpAuthzError(
          "Esta delegação pertence a outro cliente OAuth.",
          "GRANT_NOT_FOUND",
          403,
        );
      }
      if (delRow.status !== "active") {
        throw new McpDomainValidationError(
          "DELEGATION_INACTIVE",
          `Delegação não está ativa (status atual: ${delRow.status}).`,
          { delegationStatus: delRow.status },
        );
      }
      if (delRow.expiresAt.getTime() <= now.getTime()) {
        await tx
          .update(gmCopilotCombatDelegation)
          .set({ status: "expired", updatedAt: now })
          .where(eq(gmCopilotCombatDelegation.id, delRow.id));
        throw new McpDomainValidationError(
          "DELEGATION_EXPIRED",
          "O prazo da delegação deste encontro expirou.",
          { delegationStatus: "expired" },
        );
      }

      const run: GmEncounterRunData = structuredClone(runRow.data);
      const lookup = findRollRequest(run.combat.interactiveRolls, input.rollRequestId);
      if (!lookup) {
        throw new McpDomainValidationError(
          "ROLL_NOT_FOUND",
          `Pedido de rolagem "${input.rollRequestId}" não encontrado neste encontro.`,
          { currentRevision: sess.revision },
        );
      }
      const req = lookup.request;

      const combatant = run.combat.combatants.find((c) => c.id === req.actorId);
      const isDelegatedNpc = Boolean(
        combatant &&
          !combatant.ownerId &&
          delRow.delegatedCombatantIds.includes(combatant.id),
      );
      const authz = authorizeRollResolution({
        request: req,
        actorCombatant: combatant,
        requesterRole: "mcp-copilot",
        activeLeaseController: null,
        mcpDelegatedAllowed: isDelegatedNpc,
      });
      if (!authz.ok) {
        throw new McpDomainValidationError(
          combatant?.ownerId ? "PLAYER_HERO_DELEGATION_FORBIDDEN" : "COMBATANT_NOT_DELEGATED",
          authz.error,
          { status: 403 },
        );
      }

      if (req.status !== "pending") {
        return {
          resourceId: delRow.id,
          payload: {
            ok: true,
            alreadyResolved: true,
            rollRequestId: req.id,
            actorId: req.actorId,
            actorName: req.actorName,
            kind: req.kind,
            status: req.status,
            result: req.result ?? null,
            newRevision: sess.revision,
            interactiveRollsPhase: run.combat.interactiveRolls?.phase ?? "combat",
          },
        };
      }

      if (
        input.expectedRollVersion !== undefined &&
        req.version !== input.expectedRollVersion
      ) {
        throw new GmCampaignError(
          `Versão da rolagem desatualizada (esperada ${input.expectedRollVersion}, atual ${req.version}).`,
          409,
          sess.revision,
        );
      }
      if (now.getTime() < req.availableAtMs) {
        throw new GmCampaignError(
          "A janela de rolagem ainda não está disponível.",
          409,
          sess.revision,
        );
      }

      const directive = delegationDirectiveSchema.parse(delRow.directiveJson);
      const [camp] = await tx
        .select({ settings: gmCampaign.settings })
        .from(gmCampaign)
        .where(eq(gmCampaign.id, grant.campaignId));
      const campSettings = camp?.settings;

      const applyOpts: ApplyActionOptions = {
        aooMode: "prompt",
        shouldPromptAoo: (reactor) => {
          if (reactor.team === "party" && reactor.ownerId) return true;
          if (delRow.delegatedCombatantIds.includes(reactor.id)) {
            return directive.aooPolicy === "copilot_prompt";
          }
          return run.unitControl[reactor.id] === "manual";
        },
        revealHpInLog: (target) =>
          target.team === "party" || Boolean(campSettings?.showEnemyHpToPlayers),
        enforceAdjudicatedInvisibility: Boolean(
          run.vision?.enabled &&
            run.vision.mode !== "off" &&
            (run.vision.enforceConcealment || campSettings?.enforceIlluminationConcealment),
        ),
        getConcealmentPercent: (attacker, target, current) =>
          combatConcealmentForAttack({ ...run, combat: current }, attacker, target, campSettings),
        rollResolutionSource: "delegated",
        nowMs: now.getTime(),
      };

      const prevLogLen = run.combat.log.length;
      const applied = resolveCombatActionWithFogBump({
        combat: run.combat,
        action: {
          type: "resolve-roll",
          actorId: req.actorId,
          rollRequestId: req.id,
          ...(input.expectedRollVersion !== undefined
            ? { expectedRollVersion: input.expectedRollVersion }
            : {}),
        },
        vision: run.vision,
        applyOpts,
      });
      run.combat = applied.combat;

      const syncedRun = syncRunAooClock(syncRunVisionMemory(run), campSettings, now);
      await tx
        .update(gmEncounterRun)
        .set({ data: syncedRun, updatedAt: now })
        .where(eq(gmEncounterRun.id, runRow.id));
      await syncCombatHeroVitalsTx(tx, grant.campaignId, syncedRun, nowIso);

      const resolvedLookup = findRollRequest(syncedRun.combat.interactiveRolls, req.id);
      const resolved = resolvedLookup?.request;
      const newLogs = syncedRun.combat.log.slice(prevLogLen);
      for (const ev of newLogs) {
        await appendGmSessionEventTx(tx, {
          campaignId: grant.campaignId,
          sessionId: sess.id,
          visibility: "public",
          kind: "combat",
          actorUserId: principal.userId,
          summary: ev.message,
          payload: buildCombatRollEventPayload(ev, syncedRun.combat, {
            resolutionSource: ev.resolutionSource ?? "delegated",
          }),
        });
      }

      await appendGmSessionEventTx(tx, {
        campaignId: grant.campaignId,
        sessionId: sess.id,
        visibility: "gm-secret",
        kind: "system",
        actorUserId: principal.userId,
        summary: `[Delegado · ${req.actorName}] Rolagem canônica (${req.title}) resolvida via MCP.`,
        payload: {
          source: "copilot_delegation",
          event: "pending_roll_resolved",
          delegationId: delRow.id,
          encounterRunId: runRow.id,
          rollRequestId: req.id,
          actorId: req.actorId,
          kind: req.kind,
          correlationId: principal.correlationId,
        },
      });

      const nextRevision = sess.revision + 1;
      await tx
        .update(gmSession)
        .set({ revision: nextRevision, updatedAt: now })
        .where(eq(gmSession.id, sess.id));

      const receipt: Record<string, unknown> = {
        revision: nextRevision,
        delegationId: delRow.id,
        rollRequestId: req.id,
        actorId: req.actorId,
      };
      await tx.insert(gmCommand).values({
        id: randomUUID(),
        campaignId: grant.campaignId,
        sessionId: sess.id,
        actorId: principal.userId,
        idempotencyKey: `coproll-${input.idempotencyKey}`.slice(0, 120),
        payloadHash,
        resultingRevision: nextRevision,
        receipt,
        createdAt: now,
      });

      const remainingDelegatedPendingRolls = (
        syncedRun.combat.interactiveRolls?.pending ?? []
      )
        .filter((p) => {
          if (p.status !== "pending") return false;
          const c = syncedRun.combat.combatants.find((u) => u.id === p.actorId);
          return Boolean(c && !c.ownerId && delRow.delegatedCombatantIds.includes(c.id));
        })
        .map((p) => ({
          rollRequestId: p.id,
          kind: p.kind,
          actorId: p.actorId,
          actorName: p.actorName,
          title: p.title,
          version: p.version,
        }));

      return {
        resourceId: delRow.id,
        payload: {
          ok: true,
          executedByEngine: true,
          alreadyResolved: false,
          campaignId: grant.campaignId,
          sessionId: sess.id,
          encounterRunId: runRow.id,
          delegationId: delRow.id,
          rollRequestId: req.id,
          actorId: req.actorId,
          actorName: req.actorName,
          kind: req.kind,
          status: resolved?.status ?? "resolved",
          result: resolved?.result ?? null,
          logs: newLogs.map((l) => ({ type: l.type, message: l.message })),
          newRevision: nextRevision,
          round: syncedRun.combat.round,
          interactiveRollsPhase: syncedRun.combat.interactiveRolls?.phase ?? "combat",
          remainingDelegatedPendingRolls,
        },
      };
    },
  });
}
