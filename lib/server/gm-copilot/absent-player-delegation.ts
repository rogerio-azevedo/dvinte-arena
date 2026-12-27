import { createHash, randomUUID } from "node:crypto";
import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  gmCampaign,
  gmCommand,
  gmCopilotGrant,
  gmCopilotIdempotency,
  gmEncounterRun,
  gmEvent,
  gmHero,
  gmMember,
  gmPcControlLease,
  gmSession,
  gmSessionCopilotConfig,
  oauthClient,
  oauthConsent,
} from "@/lib/db/schema";
import {
  combatConcealmentForAttack,
  resolveCombatActionWithFogBump,
  syncRunAooClock,
  syncRunVisionMemory,
} from "@/lib/game/gm-campaign/engine";
import {
  actionKindsForResources,
  evaluatePostActionLeaseCompletion,
  normalizeCampaignAbsencePolicy,
  normalizeMemberAbsencePreference,
  PC_LEASE_CONTROLLER_LABELS,
  PC_LEASE_SCOPE_LABELS,
  resourcePermissionsToKinds,
  toPublicPcLeaseView,
  type GmPcControlLeaseRecord,
  type PublicPcControlLeaseView,
} from "@/lib/game/gm-campaign/pc-control";
import { buildCombatRollEventPayload } from "@/lib/game/gm-campaign/projection";
import type { GmEncounterRunData } from "@/lib/game/gm-campaign/types";
import {
  ABSENT_PLAYER_DEFAULT_MAX_ACTIONS_PER_TURN,
  ABSENT_PLAYER_DELEGATE_SCOPE,
  authorizeAbsentPcRollResolution,
  buildAbsentPcLeaseSummaryView,
  buildAbsentPcPerceptionProjection,
  computeAbsentPcLegalActions,
  createAbsentPcCopilotLeaseSchema,
  evaluatePostRollAbsentPcLeaseCompletion,
  resolveAbsentPlayerCopilotControl,
  selectAndValidateAbsentPcAction,
  type AbsentPlayerCopilotControlResolution,
  type AbsentPlayerGrantContext,
  type AbsentPlayerOwnerContext,
} from "@/lib/game/gm-copilot/absent-player-delegation";
import {
  currentActor,
  publicAc,
  type ApplyActionOptions,
} from "@/lib/rules/combat/engine";
import {
  findRollRequest,
  hasBlockingPendingRolls,
} from "@/lib/rules/interactive-rolls";
import type { CharacterBuild, CombatAction } from "@/lib/rules/types";
import { GmCampaignError } from "@/lib/server/gm-campaign/errors";
import { isGmPcTemporaryControlEnabled } from "@/lib/server/gm-campaign/flag";
import {
  loadActivePcLeasesForRunTx,
  rowToPcLeaseRecord,
  syncStalePcLeaseStatusTx,
} from "@/lib/server/gm-campaign/pc-control-store";
import { loadSessionPresenceMapTx } from "@/lib/server/gm-campaign/presence-store";
import { findActivePeerDelegationLeaseForHeroTx } from "@/lib/server/gm-campaign/peer-delegation-store";
import {
  appendGmSessionEventTx,
  syncCombatHeroVitalsTx,
} from "@/lib/server/gm-campaign/store";
import { assertSafeNarrativeString } from "./character-build";
import {
  getMcpResourceUrl,
  isMcpAllowedForUser,
  isMcpLiveSessionEnabled,
  MCP_IDEMPOTENCY_TTL_MS,
} from "./config";
import {
  enforceServerlessRateLimitTx,
  McpAuthzError,
  verifyUserAndPilotAccessTx,
  writeCopilotAuditLog,
  writeCopilotAuditLogTx,
  type CopilotDbTx,
  type VerifiedMcpPrincipal,
} from "./grants";
import {
  hashPayload,
  McpDomainValidationError,
  UNTRUSTED_DATA_NOTICE,
} from "./tools";

// =========================================================================
// Feature flags (fail-closed) — Copiloto MCP para personagem ausente
// =========================================================================

/**
 * Kill-switch independente do lado do servidor para cobertura de PC ausente via Copiloto MCP.
 * Fail-closed em TODOS os ambientes: exige cumulativamente:
 * - `MCP_ENABLED=true`
 * - `MCP_LIVE_SESSION_ENABLED=true`
 * - `GM_PC_TEMPORARY_CONTROL_ENABLED=true`
 * - `MCP_ABSENT_PLAYER_COPILOT_ENABLED=true`
 */
export function isMcpAbsentPlayerCopilotEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (!isMcpLiveSessionEnabled(env)) return false;
  if (!isGmPcTemporaryControlEnabled(env)) return false;
  const raw = env.MCP_ABSENT_PLAYER_COPILOT_ENABLED?.trim().toLowerCase();
  return raw === "true" || raw === "1" || raw === "on";
}

export function isMcpAbsentPlayerCopilotAllowedForUser(
  userId: string,
  email?: string | null,
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (!isMcpAbsentPlayerCopilotEnabled(env)) return false;
  return isMcpAllowedForUser(userId, email, env);
}

function isMissingRelationError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code =
    (err as { code?: unknown; cause?: { code?: unknown } }).code ??
    (err as { cause?: { code?: unknown } }).cause?.code;
  return code === "42P01" || code === "42703";
}

function isUniqueViolationError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code =
    (err as { code?: unknown; cause?: { code?: unknown } }).code ??
    (err as { cause?: { code?: unknown } }).cause?.code;
  return code === "23505";
}

function stableHash(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function throwForRejectedResolution(
  resolution: Extract<AbsentPlayerCopilotControlResolution, { authorized: false }>,
  extra?: Record<string, unknown>,
): never {
  if (resolution.code === "INSUFFICIENT_SCOPE") {
    throw new McpAuthzError(resolution.message, "INSUFFICIENT_SCOPE", 403, [
      ABSENT_PLAYER_DELEGATE_SCOPE,
    ]);
  }
  if (resolution.code === "GRANT_NOT_FOUND") {
    throw new McpAuthzError(resolution.message, "GRANT_NOT_FOUND", 403);
  }
  if (resolution.code === "ROLE_REVOKED") {
    throw new McpAuthzError(resolution.message, "ROLE_REVOKED", 403);
  }
  throw new McpDomainValidationError(resolution.code, resolution.message, {
    status: resolution.status,
    ...extra,
  });
}

// =========================================================================
// Verificação transacional do escopo independente + idempotência atômica
// =========================================================================

async function requireAuthorizedAbsentPlayerGrantTx(
  tx: CopilotDbTx,
  principal: VerifiedMcpPrincipal,
  campaignId: string,
  kind: "read" | "write",
): Promise<AbsentPlayerGrantContext> {
  const { consentedScopes } = await verifyUserAndPilotAccessTx(tx, principal, {
    lockShare: kind === "write",
  });

  if (
    !principal.tokenScopes.has(ABSENT_PLAYER_DELEGATE_SCOPE) ||
    !consentedScopes.has(ABSENT_PLAYER_DELEGATE_SCOPE)
  ) {
    throw new McpAuthzError(
      `Escopo insuficiente no token ou consentimento OAuth: requer "${ABSENT_PLAYER_DELEGATE_SCOPE}".`,
      "INSUFFICIENT_SCOPE",
      403,
      [ABSENT_PLAYER_DELEGATE_SCOPE],
    );
  }

  const now = new Date();
  const grantQuery = tx
    .select({
      grantId: gmCopilotGrant.id,
      campaignId: gmCopilotGrant.campaignId,
      scopes: gmCopilotGrant.scopes,
      expiresAt: gmCopilotGrant.expiresAt,
    })
    .from(gmCopilotGrant)
    .where(
      and(
        eq(gmCopilotGrant.userId, principal.userId),
        eq(gmCopilotGrant.clientId, principal.clientId),
        eq(gmCopilotGrant.campaignId, campaignId),
        eq(gmCopilotGrant.resource, principal.resource),
        isNull(gmCopilotGrant.revokedAt),
        gt(gmCopilotGrant.expiresAt, now),
      ),
    )
    .orderBy(desc(gmCopilotGrant.createdAt))
    .limit(1);

  const [grantRow] = kind === "write" ? await grantQuery.for("update") : await grantQuery;
  if (!grantRow) {
    throw new McpAuthzError(
      "Campanha não autorizada para esta conexão MCP ou autorização revogada/expirada.",
      "GRANT_NOT_FOUND",
      403,
    );
  }

  const memberQuery = tx
    .select({
      role: gmMember.role,
      status: gmMember.status,
    })
    .from(gmMember)
    .where(
      and(
        eq(gmMember.campaignId, campaignId),
        eq(gmMember.userId, principal.userId),
      ),
    )
    .limit(1);
  const [memberRow] = kind === "write" ? await memberQuery.for("share") : await memberQuery;

  const gmRoleActive = Boolean(
    memberRow && memberRow.role === "gm" && memberRow.status === "active",
  );
  if (!gmRoleActive) {
    throw new McpAuthzError(
      "Você não possui papel ativo de Mestre nesta campanha.",
      "ROLE_REVOKED",
      403,
    );
  }

  const grantScopes = grantRow.scopes as readonly string[];
  const effectiveScopes = new Set<string>(
    grantScopes.filter((s) => principal.tokenScopes.has(s) && consentedScopes.has(s)),
  );
  if (!effectiveScopes.has(ABSENT_PLAYER_DELEGATE_SCOPE)) {
    throw new McpAuthzError(
      `A autorização desta campanha não inclui o escopo "${ABSENT_PLAYER_DELEGATE_SCOPE}".`,
      "INSUFFICIENT_SCOPE",
      403,
      [ABSENT_PLAYER_DELEGATE_SCOPE],
    );
  }

  await enforceServerlessRateLimitTx(tx, principal.userId, principal.clientId, kind);

  await tx
    .update(gmCopilotGrant)
    .set({ lastUsedAt: now, updatedAt: now })
    .where(eq(gmCopilotGrant.id, grantRow.grantId));

  return {
    grantId: grantRow.grantId,
    campaignId: grantRow.campaignId,
    clientId: principal.clientId,
    gmUserId: principal.userId,
    gmRoleActive: true,
    effectiveScopes,
  };
}

async function runAuthorizedAbsentPlayerWriteTx<
  T extends Record<string, unknown>,
>(input: {
  principal: VerifiedMcpPrincipal;
  campaignId: string;
  operation: string;
  auditAction: string;
  idempotencyKey: string;
  payloadHash: string;
  execute: (
    tx: CopilotDbTx,
    grant: AbsentPlayerGrantContext,
  ) => Promise<{ resourceId: string; payload: T }>;
}): Promise<{ replay: boolean; resourceId: string | null; payload: T }> {
  const {
    principal,
    campaignId,
    operation,
    auditAction,
    idempotencyKey,
    payloadHash,
    execute,
  } = input;
  const lockKey = `absent-pc|${principal.userId}|${principal.clientId}|${campaignId}|${operation}|${idempotencyKey}`;

  return db.transaction(async (tx) => {
    const grant = await requireAuthorizedAbsentPlayerGrantTx(
      tx,
      principal,
      campaignId,
      "write",
    );

    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`);

    const now = new Date();
    const [prior] = await tx
      .select()
      .from(gmCopilotIdempotency)
      .where(
        and(
          eq(gmCopilotIdempotency.userId, principal.userId),
          eq(gmCopilotIdempotency.clientId, principal.clientId),
          eq(gmCopilotIdempotency.campaignId, grant.campaignId),
          eq(gmCopilotIdempotency.operation, operation),
          eq(gmCopilotIdempotency.idempotencyKey, idempotencyKey),
        ),
      );

    if (prior) {
      if (prior.expiresAt.getTime() > now.getTime()) {
        if (prior.payloadHash !== payloadHash) {
          throw new GmCampaignError(
            "IDEMPOTENCY_CONFLICT: Chave de idempotência já utilizada com payload diferente.",
            409,
          );
        }
        await writeCopilotAuditLogTx(tx, {
          correlationId: principal.correlationId,
          userId: principal.userId,
          clientId: principal.clientId,
          campaignId: grant.campaignId,
          action: auditAction,
          origin: principal.origin,
          resourceId: prior.resourceId,
          outcome: "ok",
        });
        return {
          replay: true,
          resourceId: prior.resourceId,
          payload: { ...prior.responseJson, idempotentReplay: true } as unknown as T,
        };
      }
      await tx
        .delete(gmCopilotIdempotency)
        .where(eq(gmCopilotIdempotency.id, prior.id));
    }

    const result = await execute(tx, grant);

    await tx.insert(gmCopilotIdempotency).values({
      id: randomUUID(),
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: grant.campaignId,
      operation,
      idempotencyKey,
      payloadHash,
      resourceId: result.resourceId,
      responseJson: result.payload,
      createdAt: now,
      expiresAt: new Date(now.getTime() + MCP_IDEMPOTENCY_TTL_MS),
    });

    await writeCopilotAuditLogTx(tx, {
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: grant.campaignId,
      action: auditAction,
      origin: principal.origin,
      resourceId: result.resourceId,
      outcome: "ok",
    });

    return {
      replay: false,
      resourceId: result.resourceId,
      payload: result.payload,
    };
  });
}

async function countAbsentPcActionsUsedThisTurnTx(
  tx: CopilotDbTx,
  params: {
    sessionId: string;
    leaseId: string;
    round: number;
    turnIndex: number;
  },
): Promise<number> {
  const [row] = await tx
    .select({ count: sql<number>`count(*)::int` })
    .from(gmEvent)
    .where(
      and(
        eq(gmEvent.sessionId, params.sessionId),
        eq(gmEvent.visibility, "gm-secret"),
        sql`${gmEvent.payload}->>'source' = 'absent_pc_copilot'`,
        sql`${gmEvent.payload}->>'event' = 'absent_pc_action_executed'`,
        sql`${gmEvent.payload}->>'leaseId' = ${params.leaseId}`,
        sql`(${gmEvent.payload}->>'round')::int = ${params.round}`,
        sql`(${gmEvent.payload}->>'turnIndex')::int = ${params.turnIndex}`,
      ),
    );
  return row?.count ?? 0;
}

async function assertSessionCopilotReadEnabledTx(
  tx: CopilotDbTx,
  campaignId: string,
  sessionId: string,
  nowMs: number,
): Promise<void> {
  let joined:
    | {
        sessionId: string;
        phase: string;
        readEnabled: boolean | null;
        expiresAt: Date | null;
      }
    | undefined;
  try {
    const [row] = await tx
      .select({
        sessionId: gmSession.id,
        phase: gmSession.phase,
        readEnabled: gmSessionCopilotConfig.readEnabled,
        expiresAt: gmSessionCopilotConfig.expiresAt,
      })
      .from(gmSession)
      .leftJoin(
        gmSessionCopilotConfig,
        and(
          eq(gmSessionCopilotConfig.sessionId, gmSession.id),
          eq(gmSessionCopilotConfig.campaignId, gmSession.campaignId),
        ),
      )
      .where(
        and(
          eq(gmSession.id, sessionId),
          eq(gmSession.campaignId, campaignId),
        ),
      );
    joined = row;
  } catch (err) {
    if (isMissingRelationError(err)) {
      throw new McpAuthzError(
        "Copiloto ao vivo pendente de migração.",
        "LIVE_SESSION_DISABLED",
        503,
      );
    }
    throw err;
  }

  if (!joined) {
    throw new GmCampaignError("Sessão não encontrada nesta campanha.", 404);
  }
  if (joined.phase === "closed") {
    throw new McpAuthzError(
      "Esta sessão já foi encerrada; o acesso ao vivo do Copiloto foi desligado automaticamente.",
      "SESSION_COPILOT_DISABLED",
      403,
    );
  }

  const liveReadActive =
    Boolean(joined.readEnabled) &&
    (!joined.expiresAt || joined.expiresAt.getTime() > nowMs);
  if (!liveReadActive) {
    throw new McpAuthzError(
      "Copiloto ao vivo está desligado nesta sessão.",
      "SESSION_COPILOT_DISABLED",
      403,
    );
  }
}

async function loadOwnerMemberContextTx(
  tx: CopilotDbTx,
  params: {
    campaignId: string;
    sessionId: string;
    sessionOpenedAt: Date;
    ownerUserId: string;
    nowMs: number;
  },
): Promise<AbsentPlayerOwnerContext | null> {
  const [ownerRow] = await tx
    .select({
      userId: gmMember.userId,
      status: gmMember.status,
      absencePreference: gmMember.absencePreference,
    })
    .from(gmMember)
    .where(
      and(
        eq(gmMember.campaignId, params.campaignId),
        eq(gmMember.userId, params.ownerUserId),
      ),
    )
    .limit(1);
  if (!ownerRow) return null;

  const presenceMap = await loadSessionPresenceMapTx(tx, {
    campaignId: params.campaignId,
    sessionId: params.sessionId,
    sessionOpenedAt: params.sessionOpenedAt,
    memberUserIds: [ownerRow.userId],
    nowMs: params.nowMs,
  });

  return {
    userId: ownerRow.userId,
    status: ownerRow.status,
    presenceState: presenceMap.get(ownerRow.userId) ?? "indeterminate",
    absencePreference: normalizeMemberAbsencePreference(ownerRow.absencePreference),
  };
}

async function loadPartyBuildsForCampaignTx(
  tx: CopilotDbTx,
  campaignId: string,
): Promise<CharacterBuild[]> {
  const heroes = await tx
    .select({ id: gmHero.id, build: gmHero.build })
    .from(gmHero)
    .where(
      and(
        eq(gmHero.campaignId, campaignId),
        eq(gmHero.status, "active"),
        isNull(gmHero.archivedAt),
      ),
    );
  return heroes.map((h) => ({ ...h.build, id: h.id }));
}

// =========================================================================
// Concessão específica pelo Mestre (controller = "copilot", single_turn)
// =========================================================================

/**
 * Concede uma lease temporária (`controller = "copilot"`, `scopeKind = "single_turn"`)
 * para que um cliente MCP autorizado cubra um PC de jogador comprovadamente ausente.
 *
 * Regras fail-closed:
 * - Exige `MCP_ABSENT_PLAYER_COPILOT_ENABLED=true` e conta GM habilitada no piloto;
 * - Exige política da campanha (`allowTemporaryControl && allowExternalCopilot`);
 * - Exige opt-in prévio do dono (`ownerPref.allowExternalCopilot`) e teto de recursos;
 * - Exige presença real estritamente `"absent"` (nunca `"online"` ou `"indeterminate"`);
 * - Exige cliente OAuth + consentimento + `gm_copilot_grant` ativo com `session:combat:delegate:absent-player`;
 * - Vincula `authorizedClientId` e `authorizedGrantId` na linha de `gm_pc_control_lease`;
 * - Garante no máximo 1 lease ativa por combatente e nunca altera `gm_hero.owner_id`.
 */
export async function createAbsentPcCopilotLeaseAsGm(params: {
  gmUserId: string;
  gmEmail?: string | null;
  campaignId: string;
  sessionId: string;
  rawInput: unknown;
  origin?: string | null;
}): Promise<{
  ok: true;
  revision: number;
  lease: PublicPcControlLeaseView;
  authorizedClientId: string;
  authorizedGrantId: string;
}> {
  if (!isMcpAbsentPlayerCopilotEnabled()) {
    throw new GmCampaignError(
      "Controle de personagem ausente pelo Copiloto MCP está desligado neste ambiente (MCP_ABSENT_PLAYER_COPILOT_ENABLED=false).",
      503,
    );
  }
  if (!isMcpAbsentPlayerCopilotAllowedForUser(params.gmUserId, params.gmEmail)) {
    throw new GmCampaignError(
      "Sua conta não está habilitada no piloto do Copiloto MCP para personagem ausente.",
      403,
    );
  }

  const parsed = createAbsentPcCopilotLeaseSchema.safeParse(params.rawInput);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new GmCampaignError(
      first
        ? `Dados inválidos (${first.path.join(".") || "corpo"}): ${first.message}`
        : "Dados inválidos.",
      400,
    );
  }
  const input = parsed.data;
  const reasonProblem = assertSafeNarrativeString(input.reason, "reason");
  if (reasonProblem) {
    throw new GmCampaignError(reasonProblem, 400);
  }

  const payloadHash = stableHash({ op: "create_absent_pc_copilot_lease", ...input });
  const resource = getMcpResourceUrl();

  let created: {
    ok: true;
    revision: number;
    lease: PublicPcControlLeaseView;
    authorizedClientId: string;
    authorizedGrantId: string;
  };

  try {
    created = await db.transaction(async (tx) => {
      const [gmMemberRow] = await tx
        .select()
        .from(gmMember)
        .where(
          and(
            eq(gmMember.campaignId, params.campaignId),
            eq(gmMember.userId, params.gmUserId),
            eq(gmMember.status, "active"),
          ),
        );
      if (!gmMemberRow) throw new GmCampaignError("Sessão indisponível.", 404);
      if (gmMemberRow.role !== "gm") {
        throw new GmCampaignError(
          "Apenas o mestre pode conceder cobertura pelo Copiloto MCP para um herói ausente.",
          403,
        );
      }

      // Lock ordenado: gm_session -> gm_encounter_run -> gm_pc_control_lease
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
      if (!sess) throw new GmCampaignError("Sessão indisponível.", 404);

      const [prior] = await tx
        .select()
        .from(gmCommand)
        .where(
          and(
            eq(gmCommand.sessionId, sess.id),
            eq(gmCommand.actorId, params.gmUserId),
            eq(gmCommand.idempotencyKey, input.idempotencyKey),
          ),
        );
      if (prior) {
        if (prior.payloadHash !== payloadHash) {
          throw new GmCampaignError(
            "Chave de idempotência reutilizada com solicitação diferente.",
            409,
            sess.revision,
          );
        }
        return prior.receipt as {
          ok: true;
          revision: number;
          lease: PublicPcControlLeaseView;
          authorizedClientId: string;
          authorizedGrantId: string;
        };
      }

      if (sess.revision !== input.expectedRevision) {
        throw new GmCampaignError(
          "A mesa foi atualizada por outro participante. Sincronize antes de conceder cobertura.",
          409,
          sess.revision,
        );
      }
      if (sess.phase !== "combat" || !sess.activeRunId) {
        throw new GmCampaignError(
          "Cobertura por Copiloto MCP só pode ser concedida durante um combate ativo.",
          409,
          sess.revision,
        );
      }

      const [camp] = await tx
        .select()
        .from(gmCampaign)
        .where(eq(gmCampaign.id, params.campaignId));
      if (!camp || camp.status === "archived") {
        throw new GmCampaignError("Campanha indisponível.", 404);
      }

      const campaignPolicy = normalizeCampaignAbsencePolicy(
        camp.settings?.absenceControlPolicy,
      );
      if (!campaignPolicy.allowTemporaryControl || !campaignPolicy.allowExternalCopilot) {
        throw new GmCampaignError(
          "A política desta campanha não autoriza controle temporário por Copiloto MCP.",
          403,
        );
      }

      const now = new Date();
      const nowMs = now.getTime();

      // Verifica cliente OAuth ativo + consentimento + grant com o escopo independente
      const [clientRow] = await tx
        .select({ clientId: oauthClient.clientId, disabled: oauthClient.disabled })
        .from(oauthClient)
        .where(eq(oauthClient.clientId, input.authorizedClientId))
        .limit(1);
      if (!clientRow || clientRow.disabled) {
        throw new GmCampaignError(
          "Cliente OAuth selecionado não existe ou está desabilitado.",
          403,
        );
      }

      const [consentRow] = await tx
        .select({ scopes: oauthConsent.scopes })
        .from(oauthConsent)
        .where(
          and(
            eq(oauthConsent.userId, params.gmUserId),
            eq(oauthConsent.clientId, input.authorizedClientId),
          ),
        )
        .limit(1);
      if (!consentRow || !(consentRow.scopes ?? []).includes(ABSENT_PLAYER_DELEGATE_SCOPE)) {
        throw new GmCampaignError(
          `Cliente OAuth não possui consentimento ativo para o escopo "${ABSENT_PLAYER_DELEGATE_SCOPE}".`,
          403,
        );
      }

      const [grantRow] = await tx
        .select({
          id: gmCopilotGrant.id,
          scopes: gmCopilotGrant.scopes,
        })
        .from(gmCopilotGrant)
        .where(
          and(
            eq(gmCopilotGrant.userId, params.gmUserId),
            eq(gmCopilotGrant.clientId, input.authorizedClientId),
            eq(gmCopilotGrant.campaignId, params.campaignId),
            eq(gmCopilotGrant.resource, resource),
            isNull(gmCopilotGrant.revokedAt),
            gt(gmCopilotGrant.expiresAt, now),
          ),
        )
        .orderBy(desc(gmCopilotGrant.createdAt))
        .limit(1);
      if (
        !grantRow ||
        !(grantRow.scopes as readonly string[]).includes(ABSENT_PLAYER_DELEGATE_SCOPE)
      ) {
        throw new GmCampaignError(
          `Cliente OAuth não possui grant ativo nesta campanha para o escopo "${ABSENT_PLAYER_DELEGATE_SCOPE}".`,
          403,
        );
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
      if (!runRow || runRow.status !== "active" || runRow.data.combat.status !== "active") {
        throw new GmCampaignError("Não há encontro ativo em andamento.", 409, sess.revision);
      }

      const target = runRow.data.combat.combatants.find((c) => c.id === input.combatantId);
      if (!target) {
        throw new GmCampaignError("Combatente não encontrado neste encontro.", 404);
      }
      if (target.team !== "party" || !target.ownerId) {
        throw new GmCampaignError(
          "Apenas heróis pertencentes a jogadores utilizam controle temporário por Copiloto MCP (NPCs usam delegação de NPCs).",
          400,
        );
      }

      const [heroRow] = await tx
        .select()
        .from(gmHero)
        .where(
          and(
            eq(gmHero.id, target.id),
            eq(gmHero.campaignId, params.campaignId),
            eq(gmHero.ownerId, target.ownerId),
            eq(gmHero.status, "active"),
            isNull(gmHero.archivedAt),
          ),
        );
      if (!heroRow) {
        throw new GmCampaignError("Herói de jogador inválido nesta campanha.", 404);
      }

      const [ownerMemberRow] = await tx
        .select()
        .from(gmMember)
        .where(
          and(
            eq(gmMember.campaignId, params.campaignId),
            eq(gmMember.userId, heroRow.ownerId),
            eq(gmMember.status, "active"),
          ),
        );
      if (!ownerMemberRow) {
        throw new GmCampaignError("Dono do herói não é membro ativo desta campanha.", 403);
      }

      // Verifica presença real na sessão (online e indeterminate NUNCA autorizam)
      const presenceMap = await loadSessionPresenceMapTx(tx, {
        campaignId: params.campaignId,
        sessionId: sess.id,
        sessionOpenedAt: sess.openedAt,
        memberUserIds: [heroRow.ownerId],
        nowMs,
      });
      const ownerPresence = presenceMap.get(heroRow.ownerId) ?? "indeterminate";
      if (ownerPresence === "online") {
        throw new GmCampaignError(
          `${ownerMemberRow.alias} está Online na mesa — jogadores presentes não podem ser substituídos.`,
          409,
          sess.revision,
        );
      }
      if (ownerPresence !== "absent") {
        throw new GmCampaignError(
          `A presença de ${ownerMemberRow.alias} está Indeterminada. Aguarde confirmação de ausência ou use Pular turno.`,
          409,
          sess.revision,
        );
      }

      // Verifica opt-in prévio explícito do dono para Copiloto MCP e teto de recursos
      const ownerPref = normalizeMemberAbsencePreference(ownerMemberRow.absencePreference);
      if (!ownerPref.allowExternalCopilot) {
        throw new GmCampaignError(
          `${ownerMemberRow.alias} não autorizou cobertura pelo Copiloto MCP nas preferências de ausência.`,
          403,
        );
      }
      if (
        (input.allowedResources.allowConsumables && !ownerPref.resources.allowConsumables) ||
        (input.allowedResources.allowSpellSlots && !ownerPref.resources.allowSpellSlots) ||
        (input.allowedResources.allowDailyAbilities && !ownerPref.resources.allowDailyAbilities) ||
        (input.allowedResources.allowArtifactPowers && !ownerPref.resources.allowArtifactPowers)
      ) {
        throw new GmCampaignError(
          `Recursos solicitados excedem a permissão definida por ${ownerMemberRow.alias}.`,
          403,
        );
      }

      // Garante no máximo 1 lease ativa por combatente no encontro
      const existingActive = await tx
        .select()
        .from(gmPcControlLease)
        .where(
          and(
            eq(gmPcControlLease.encounterRunId, runRow.id),
            eq(gmPcControlLease.combatantId, target.id),
            eq(gmPcControlLease.status, "active"),
          ),
        )
        .for("update");
      for (const old of existingActive) {
        if (old.expiresAt.getTime() <= nowMs) {
          await tx
            .update(gmPcControlLease)
            .set({
              status: "expired",
              revocationReason: "ttl_expired",
              updatedAt: now,
            })
            .where(eq(gmPcControlLease.id, old.id));
        } else {
          throw new GmCampaignError(
            `${heroRow.name} já possui uma concessão temporária ativa. Revogue ou devolva a atual antes de criar outra.`,
            409,
            sess.revision,
          );
        }
      }

      const activePeerLease = await findActivePeerDelegationLeaseForHeroTx(tx, {
        campaignId: params.campaignId,
        sessionId: sess.id,
        gmHeroId: heroRow.id,
        combatantId: target.id,
        activeRunId: runRow.id,
        nowMs,
      });
      if (activePeerLease) {
        throw new GmCampaignError(
          `${heroRow.name} está sob delegação voluntária ativa para ${activePeerLease.recipientAlias}. Encerre a delegação antes de conceder turno ao Copiloto.`,
          409,
          sess.revision,
        );
      }

      const leaseId = randomUUID();
      const expiresAt = new Date(nowMs + input.ttlMinutes * 60 * 1000);
      const startRound = runRow.data.combat.round;
      const startTurnIndex = runRow.data.combat.turnIndex;
      const allowedActionKinds = actionKindsForResources(input.allowedResources);
      const allowedResourceKinds = resourcePermissionsToKinds(input.allowedResources);
      const aiTactic = input.aiTactic ?? ownerPref.preferredAiTactic;

      // Garante acesso ao vivo (Leitura) habilitado na sessão enquanto a lease durar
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
          enabledByUserId: params.gmUserId,
          enabledAt: existingCfg?.enabledAt ?? now,
          expiresAt: cfgExpiresAt,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: gmSessionCopilotConfig.sessionId,
          set: {
            readEnabled: true,
            enabledByUserId: params.gmUserId,
            enabledAt: existingCfg?.enabledAt ?? now,
            expiresAt: cfgExpiresAt,
            updatedAt: now,
          },
        });

      const [inserted] = await tx
        .insert(gmPcControlLease)
        .values({
          id: leaseId,
          campaignId: params.campaignId,
          sessionId: sess.id,
          encounterRunId: runRow.id,
          gmHeroId: heroRow.id,
          combatantId: target.id,
          ownerUserId: heroRow.ownerId,
          grantedByGmUserId: params.gmUserId,
          grantedByUserId: params.gmUserId,
          delegateUserId: null,
          grantOrigin: "absent_copilot",
          controller: "copilot",
          authorizedClientId: input.authorizedClientId,
          authorizedGrantId: grantRow.id,
          reason: input.reason,
          policyVersion: ownerPref.policyVersion,
          scopeKind: input.scopeKind,
          allowedActionKinds,
          allowedResourceKinds,
          aiTactic,
          startRound,
          startTurnIndex,
          maxRound: null,
          status: "active",
          revocationReason: null,
          revokedByUserId: null,
          revokedAt: null,
          completedAt: null,
          revision: 1,
          createdAt: now,
          updatedAt: now,
          expiresAt,
        })
        .returning();

      const nextRevision = sess.revision + 1;
      await tx
        .update(gmSession)
        .set({ revision: nextRevision, updatedAt: now })
        .where(eq(gmSession.id, sess.id));

      const controllerLabel = PC_LEASE_CONTROLLER_LABELS.copilot;
      const scopeLabel = PC_LEASE_SCOPE_LABELS[input.scopeKind];

      await appendGmSessionEventTx(tx, {
        campaignId: params.campaignId,
        sessionId: sess.id,
        visibility: "public",
        kind: "system",
        actorUserId: params.gmUserId,
        summary: `Controle temporário ativado para ${heroRow.name} (${controllerLabel} · ${scopeLabel}) enquanto ${ownerMemberRow.alias} está ausente.`,
        payload: {
          source: "pc_control_lease",
          event: "granted",
          leaseId,
          gmHeroId: heroRow.id,
          combatantId: target.id,
          ownerUserId: heroRow.ownerId,
          controller: "copilot",
          scopeKind: input.scopeKind,
          allowedResourceKinds,
        },
      });

      await appendGmSessionEventTx(tx, {
        campaignId: params.campaignId,
        sessionId: sess.id,
        visibility: "gm-secret",
        kind: "system",
        actorUserId: params.gmUserId,
        summary: `[Auditoria · Controle temporário MCP] ${heroRow.name} -> ${controllerLabel} (escopo: ${scopeLabel}, motivo: ${input.reason}, recursos: ${allowedResourceKinds.join(", ")}).`,
        payload: {
          source: "absent_pc_copilot",
          event: "lease_granted_audit",
          leaseId,
          gmHeroId: heroRow.id,
          ownerUserId: heroRow.ownerId,
          grantedByGmUserId: params.gmUserId,
          authorizedClientId: input.authorizedClientId,
          authorizedGrantId: grantRow.id,
          reason: input.reason,
          policyVersion: ownerPref.policyVersion,
          scopeKind: input.scopeKind,
          aiTactic,
          allowedActionKinds,
          allowedResourceKinds,
          expiresAt: expiresAt.toISOString(),
        },
      });

      const receipt = {
        ok: true as const,
        revision: nextRevision,
        lease: toPublicPcLeaseView(rowToPcLeaseRecord(inserted!)),
        authorizedClientId: input.authorizedClientId,
        authorizedGrantId: grantRow.id,
      };

      await tx.insert(gmCommand).values({
        id: randomUUID(),
        campaignId: params.campaignId,
        sessionId: sess.id,
        actorId: params.gmUserId,
        idempotencyKey: input.idempotencyKey,
        payloadHash,
        resultingRevision: nextRevision,
        receipt: receipt as unknown as Record<string, unknown>,
        createdAt: now,
      });

      return receipt;
    });
  } catch (err) {
    if (isMissingRelationError(err)) {
      throw new GmCampaignError(
        "Tabela de controle temporário pendente de migração (execute npm run db:migrate).",
        503,
      );
    }
    if (isUniqueViolationError(err)) {
      throw new GmCampaignError(
        "Já existe uma concessão temporária ativa para este herói neste encontro.",
        409,
      );
    }
    throw err;
  }

  await writeCopilotAuditLog({
    correlationId: randomUUID(),
    userId: params.gmUserId,
    clientId: "dvinte-web-ui",
    campaignId: params.campaignId,
    action: "web.absent_pc_lease.grant",
    origin: params.origin ?? null,
    resourceId: created.lease.id,
    outcome: "ok",
  });

  return created;
}

// =========================================================================
// 1) Contexto de turno do PC ausente (get_absent_pc_turn_context)
// =========================================================================

export async function getAbsentPcTurnContextForMcp(
  principal: VerifiedMcpPrincipal,
  input: {
    campaignId: string;
    sessionId: string;
    encounterRunId: string;
    combatantId: string;
  },
): Promise<Record<string, unknown>> {
  if (!isMcpAbsentPlayerCopilotEnabled()) {
    throw new McpDomainValidationError(
      "ABSENT_PC_COPILOT_DISABLED",
      "Controle de personagem ausente pelo Copiloto MCP está desligado neste ambiente (MCP_ABSENT_PLAYER_COPILOT_ENABLED).",
      { status: 503 },
    );
  }

  return db.transaction(async (tx) => {
    const nowMs = Date.now();
    const grant = await requireAuthorizedAbsentPlayerGrantTx(
      tx,
      principal,
      input.campaignId,
      "read",
    );
    await assertSessionCopilotReadEnabledTx(tx, grant.campaignId, input.sessionId, nowMs);

    const [sess] = await tx
      .select()
      .from(gmSession)
      .where(
        and(
          eq(gmSession.id, input.sessionId),
          eq(gmSession.campaignId, grant.campaignId),
        ),
      );
    if (!sess) {
      throw new GmCampaignError("Sessão não encontrada nesta campanha.", 404);
    }

    const [camp] = await tx
      .select({ settings: gmCampaign.settings, status: gmCampaign.status })
      .from(gmCampaign)
      .where(eq(gmCampaign.id, grant.campaignId));
    if (!camp || camp.status === "archived") {
      throw new GmCampaignError("Campanha indisponível.", 404);
    }

    const [runRow] = await tx
      .select()
      .from(gmEncounterRun)
      .where(
        and(
          eq(gmEncounterRun.id, input.encounterRunId),
          eq(gmEncounterRun.sessionId, sess.id),
          eq(gmEncounterRun.campaignId, grant.campaignId),
        ),
      );
    if (!runRow) {
      throw new GmCampaignError(
        "Encontro (encounterRunId) não encontrado nesta sessão.",
        404,
      );
    }

    const combat = runRow.data.combat;
    const targetCombatant = combat.combatants.find((c) => c.id === input.combatantId);
    if (!targetCombatant) {
      throw new McpDomainValidationError(
        "COMBATANT_NOT_FOUND",
        `Combatente "${input.combatantId}" não existe neste encontro.`,
        { status: 404 },
      );
    }

    const ownerMember = targetCombatant.ownerId
      ? await loadOwnerMemberContextTx(tx, {
          campaignId: grant.campaignId,
          sessionId: sess.id,
          sessionOpenedAt: sess.openedAt,
          ownerUserId: targetCombatant.ownerId,
          nowMs,
        })
      : null;

    const runLeases = await loadActivePcLeasesForRunTx(tx, {
      campaignId: grant.campaignId,
      sessionId: sess.id,
      encounterRunId: runRow.id,
    });
    const activeLease =
      runLeases.find((l) => l.combatantId === targetCombatant.id) ?? null;

    const control = resolveAbsentPlayerCopilotControl({
      featureEnabled: true,
      principalUserId: principal.userId,
      principalClientId: principal.clientId,
      grant,
      campaignId: grant.campaignId,
      sessionId: sess.id,
      sessionPhase: sess.phase,
      activeRunId: sess.activeRunId,
      encounterRunId: runRow.id,
      combat,
      nowMs,
      intent: "turn_context",
      targetCombatant,
      campaignAbsencePolicy: normalizeCampaignAbsencePolicy(
        camp.settings?.absenceControlPolicy,
      ),
      ownerMember,
      activeLease,
    });

    if (!control.authorized) {
      throwForRejectedResolution(control, { currentRevision: sess.revision });
    }

    const perception = buildAbsentPcPerceptionProjection({
      run: runRow.data,
      actor: targetCombatant,
      doors: runRow.data.customVisual?.doors,
    });

    const pendingAoo = combat.pendingAoo ?? null;
    const rawActive = combat.initiative.length > 0 ? currentActor(combat) : null;
    const rawActiveId = pendingAoo ? pendingAoo.reactorId : (rawActive?.id ?? null);
    const activeIsPerceived =
      rawActiveId !== null && perception.perceivedCombatantIds.has(rawActiveId);
    const activeActorId = activeIsPerceived ? rawActiveId : null;
    const activeActorName = activeIsPerceived
      ? (combat.combatants.find((c) => c.id === rawActiveId)?.name ?? rawActiveId)
      : rawActiveId
        ? "Combatente oculto"
        : null;

    const leaseSummary = buildAbsentPcLeaseSummaryView(
      control.lease,
      control.effectiveResources,
    );

    const base = {
      ok: true,
      untrustedDataNotice: UNTRUSTED_DATA_NOTICE,
      scope: ABSENT_PLAYER_DELEGATE_SCOPE,
      visibilityPolicy: "combatant_perception" as const,
      campaignId: grant.campaignId,
      sessionId: sess.id,
      encounterRunId: runRow.id,
      combatantId: targetCombatant.id,
      combatantName: targetCombatant.name,
      sessionPhase: sess.phase,
      revision: sess.revision,
      round: combat.round,
      turnIndex: combat.turnIndex,
      combatStatus: combat.status,
      lease: leaseSummary,
      isPendingAoo: Boolean(pendingAoo && pendingAoo.reactorId === targetCombatant.id),
      activeActorId,
      activeActorName,
    };

    // Rolagens interativas pendentes (somente as deste PC ausente; nunca expõe rolagens de outros)
    const allPendingRolls = combat.interactiveRolls?.pending ?? [];
    const ownPendingRolls = allPendingRolls
      .filter((req) => req.status === "pending" && req.actorId === targetCombatant.id)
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
        dc: combat.interactiveRolls?.hideSaveDcFromPlayers ? null : (req.dc ?? null),
        deadlineAtMs: req.deadlineAtMs ?? null,
        version: req.version,
      }));

    if (hasBlockingPendingRolls(combat)) {
      if (ownPendingRolls.length > 0) {
        return {
          ...base,
          waitingForAbsentPcActor: false,
          waitingForAbsentPcRoll: true,
          interactiveRollsPhase: combat.interactiveRolls?.phase ?? "combat",
          pendingRolls: ownPendingRolls,
          legalActions: [],
          perceivedCombatants: perception.combatants,
          asciiBoard: perception.asciiBoard,
          boardLegend: perception.boardLegend,
          instructions:
            "Há rolagem(ns) interativa(s) pendente(s) para este personagem ausente. Use resolve_absent_pc_pending_roll informando combatantId, rollRequestId, expectedRevision e idempotencyKey. O motor DVinte realiza o RNG canônico.",
        };
      }
      return {
        ...base,
        waitingForAbsentPcActor: false,
        waitingForAbsentPcRoll: false,
        interactiveRollsPhase: combat.interactiveRolls?.phase ?? "combat",
        pendingRolls: [],
        legalActions: [],
        instructions:
          "Combate aguardando rolagens interativas de outros participantes. Aguarde sem agir.",
      };
    }

    if (combat.pendingHellfireShield) {
      return {
        ...base,
        waitingForAbsentPcActor: false,
        waitingForAbsentPcRoll: false,
        pendingRolls: [],
        legalActions: [],
        instructions:
          "Há reação pendente de Escudo Infernal (custo de CON, exclusiva do dono ou intervenção do Mestre). Aguarde.",
      };
    }

    const canActNow = pendingAoo
      ? pendingAoo.reactorId === targetCombatant.id
      : rawActive?.id === targetCombatant.id;

    if (!canActNow) {
      return {
        ...base,
        waitingForAbsentPcActor: false,
        waitingForAbsentPcRoll: false,
        pendingRolls: [],
        legalActions: [],
        instructions:
          "Ainda não é o turno deste personagem ausente. Aguarde os demais participantes.",
      };
    }

    const actionsUsedThisTurn = await countAbsentPcActionsUsedThisTurnTx(tx, {
      sessionId: sess.id,
      leaseId: control.lease.id,
      round: combat.round,
      turnIndex: combat.turnIndex,
    });

    const computed = computeAbsentPcLegalActions({
      run: runRow.data,
      actor: targetCombatant,
      ownerPref: control.ownerPreference,
      lease: control.lease,
      doors: runRow.data.customVisual?.doors,
    });

    const remainingSlots = targetCombatant.spellSlots
      .filter((s) => s.remaining > 0)
      .map((s) => ({ level: s.level, remaining: s.remaining, max: s.max }));

    return {
      ...base,
      waitingForAbsentPcActor: true,
      waitingForAbsentPcRoll: false,
      pendingRolls: [],
      actionsUsedThisTurn,
      maxActionsPerTurn: ABSENT_PLAYER_DEFAULT_MAX_ACTIONS_PER_TURN,
      blockedByResourcePolicyCount: computed.blockedByResourcePolicyCount,
      pendingAoo:
        pendingAoo && pendingAoo.reactorId === targetCombatant.id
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
        id: targetCombatant.id,
        name: targetCombatant.name,
        team: targetCombatant.team,
        hp: targetCombatant.hp,
        maxHp: targetCombatant.maxHp,
        tempHp: targetCombatant.tempHp ?? 0,
        ac: publicAc(targetCombatant, combat),
        position: targetCombatant.position,
        size: targetCombatant.size,
        speed: targetCombatant.speed,
        reachFeet: targetCombatant.reachFeet,
        conditions: targetCombatant.conditions,
        aooRemaining: targetCombatant.aooRemaining,
        usedStandard: targetCombatant.usedStandard,
        usedMove: targetCombatant.usedMove,
        fiveFootStepUsed: targetCombatant.fiveFootStepUsed,
        remainingSpellSlots: remainingSlots,
        preparedSpells: targetCombatant.spells
          .filter((s) => s.remaining > 0)
          .map((s) => ({ spellId: s.id, remaining: s.remaining })),
        consumables: (targetCombatant.consumableInstances ?? [])
          .filter((i) => i.charges > 0)
          .map((i) => ({
            instanceId: i.instanceId ?? i.itemId,
            itemId: i.itemId,
            name: i.namePt,
            charges: i.charges,
          })),
        dailyAbilities: {
          rageRemaining: targetCombatant.rageRemaining,
          smiteRemaining: targetCombatant.smiteRemaining,
          layOnHands: targetCombatant.layOnHands,
        },
      },
      perceivedCombatants: computed.perception.combatants,
      asciiBoard: computed.perception.asciiBoard,
      boardLegend: computed.perception.boardLegend,
      legalActions: computed.serializedLegalActions,
      instructions:
        "Escolha EXATAMENTE uma ação presente em legalActions (informando actionKey ou o objeto action idêntico) e envie em execute_absent_pc_combat_action com expectedRevision e idempotencyKey. O motor DVinte aplica as regras, rola os dados e encerra a concessão automaticamente ao fim do turno.",
    };
  });
}

// =========================================================================
// 2) Execução transacional de ação legal do PC ausente
// =========================================================================

export async function executeAbsentPcCombatActionForMcp(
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
  if (!isMcpAbsentPlayerCopilotEnabled()) {
    throw new McpDomainValidationError(
      "ABSENT_PC_COPILOT_DISABLED",
      "Controle de personagem ausente pelo Copiloto MCP está desligado neste ambiente (MCP_ABSENT_PLAYER_COPILOT_ENABLED).",
      { status: 503 },
    );
  }

  if (input.tacticalNotePrivate) {
    const problem = assertSafeNarrativeString(
      input.tacticalNotePrivate,
      "tacticalNotePrivate",
    );
    if (problem) {
      throw new McpDomainValidationError("UNSAFE_TEXT", problem, { status: 400 });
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

  return runAuthorizedAbsentPlayerWriteTx<Record<string, unknown>>({
    principal,
    campaignId: input.campaignId,
    operation: "execute_absent_pc_combat_action",
    auditAction: "mcp.write.execute_absent_pc_combat_action",
    idempotencyKey: input.idempotencyKey,
    payloadHash,
    execute: async (tx, grant) => {
      const now = new Date();
      const nowMs = now.getTime();
      const nowIso = now.toISOString();

      await assertSessionCopilotReadEnabledTx(tx, grant.campaignId, input.sessionId, nowMs);

      // Lock ordenado: gm_session -> gm_encounter_run -> gm_pc_control_lease
      // (mesma ordem de executeGmSessionCommand e reclaimOwnerLeasesOnPresenceTx)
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
          `Sessão pausada pelo Mestre${sess.pausedReason ? ` (${sess.pausedReason})` : ""}. Nenhuma ação de personagem ausente pode ser executada enquanto pausada.`,
          { status: 409, currentRevision: sess.revision, phase: sess.phase },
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
          `A mesa avançou para a revisão ${sess.revision}. Chame get_absent_pc_turn_context antes de agir.`,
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

      const [camp] = await tx
        .select({ settings: gmCampaign.settings, status: gmCampaign.status })
        .from(gmCampaign)
        .where(eq(gmCampaign.id, grant.campaignId));
      if (!camp || camp.status === "archived") {
        throw new GmCampaignError("Campanha indisponível.", 404);
      }

      const run: GmEncounterRunData = structuredClone(runRow.data);
      const combatant = run.combat.combatants.find((c) => c.id === input.combatantId);
      if (!combatant) {
        throw new McpDomainValidationError(
          "COMBATANT_NOT_FOUND",
          `Combatente "${input.combatantId}" não existe no combate.`,
          { status: 404 },
        );
      }

      // Valida integridade do vínculo de propriedade no banco (gm_hero.owner_id imutável)
      if (combatant.team === "party" && combatant.ownerId) {
        const [heroRow] = await tx
          .select({ id: gmHero.id, ownerId: gmHero.ownerId })
          .from(gmHero)
          .where(
            and(
              eq(gmHero.id, combatant.id),
              eq(gmHero.campaignId, grant.campaignId),
              eq(gmHero.ownerId, combatant.ownerId),
              eq(gmHero.status, "active"),
              isNull(gmHero.archivedAt),
            ),
          )
          .limit(1);
        if (!heroRow) {
          throw new McpDomainValidationError(
            "LEASE_SCOPE_MISMATCH",
            "Herói não corresponde a um personagem ativo desta campanha.",
            { status: 409 },
          );
        }
      }

      const ownerMember = combatant.ownerId
        ? await loadOwnerMemberContextTx(tx, {
            campaignId: grant.campaignId,
            sessionId: sess.id,
            sessionOpenedAt: sess.openedAt,
            ownerUserId: combatant.ownerId,
            nowMs,
          })
        : null;

      const runLeases = await loadActivePcLeasesForRunTx(
        tx,
        {
          campaignId: grant.campaignId,
          sessionId: sess.id,
          encounterRunId: runRow.id,
        },
        { forUpdate: true },
      );
      const activeLease =
        runLeases.find((l) => l.combatantId === combatant.id) ?? null;

      const wasPendingAoo = Boolean(run.combat.pendingAoo);
      const control = resolveAbsentPlayerCopilotControl({
        featureEnabled: true,
        principalUserId: principal.userId,
        principalClientId: principal.clientId,
        grant,
        campaignId: grant.campaignId,
        sessionId: sess.id,
        sessionPhase: sess.phase,
        activeRunId: sess.activeRunId,
        encounterRunId: runRow.id,
        combat: run.combat,
        nowMs,
        intent: wasPendingAoo ? "aoo_reaction" : "combat_action",
        targetCombatant: combatant,
        campaignAbsencePolicy: normalizeCampaignAbsencePolicy(
          camp.settings?.absenceControlPolicy,
        ),
        ownerMember,
        activeLease,
      });

      if (!control.authorized) {
        throwForRejectedResolution(control, { currentRevision: sess.revision });
      }

      const prevRound = run.combat.round;
      const prevTurnIndex = run.combat.turnIndex;

      // Trava contra loop de ações no mesmo turno
      const prevActionsCount = await countAbsentPcActionsUsedThisTurnTx(tx, {
        sessionId: sess.id,
        leaseId: control.lease.id,
        round: prevRound,
        turnIndex: prevTurnIndex,
      });
      if (!wasPendingAoo && prevActionsCount >= ABSENT_PLAYER_DEFAULT_MAX_ACTIONS_PER_TURN) {
        throw new McpDomainValidationError(
          "MAX_ACTIONS_PER_TURN_EXCEEDED",
          `Limite de ${ABSENT_PLAYER_DEFAULT_MAX_ACTIONS_PER_TURN} ações neste turno atingido para ${combatant.name}.`,
          {
            status: 409,
            actionsUsedThisTurn: prevActionsCount,
            maxActionsPerTurn: ABSENT_PLAYER_DEFAULT_MAX_ACTIONS_PER_TURN,
          },
        );
      }

      // Validação estrita de recursos/consentimento + percepção + motor canônico
      const selection = selectAndValidateAbsentPcAction({
        run,
        actor: combatant,
        ownerPref: control.ownerPreference,
        lease: control.lease,
        doors: run.customVisual?.doors,
        selector: {
          actionKey: input.actionKey,
          action: input.action,
        },
      });
      if (!selection.ok) {
        throw new McpDomainValidationError(selection.code, selection.message, {
          status: selection.status,
          currentRevision: sess.revision,
          ...selection.details,
        });
      }

      const campSettings = camp.settings;
      const partyBuilds = await loadPartyBuildsForCampaignTx(tx, grant.campaignId);
      const applyOpts: ApplyActionOptions = {
        aooMode: "prompt",
        shouldPromptAoo: (reactor) => {
          if (reactor.team === "party" && reactor.ownerId) return true;
          return run.unitControl[reactor.id] === "manual";
        },
        revealHpInLog: (target) =>
          target.team === "party" || Boolean(campSettings?.showEnemyHpToPlayers),
        enforceAdjudicatedInvisibility: true,
        getConcealmentPercent: (attacker, target, current) =>
          combatConcealmentForAttack({ ...run, combat: current }, attacker, target, campSettings),
        isTargetDetectable: (_attacker, target) =>
          selection.perception.perceivedCombatantIds.has(target.id),
      };

      const prevLogLen = run.combat.log.length;
      const actionToRun = selection.matched;

      let applied: ReturnType<typeof resolveCombatActionWithFogBump>;
      try {
        applied = resolveCombatActionWithFogBump({
          combat: run.combat,
          action: actionToRun,
          vision: run.vision,
          enforcePerceptionValidation: true,
          partyBuilds,
          applyOpts,
        });
      } catch (err) {
        throw new McpDomainValidationError(
          "ILLEGAL_ACTION",
          err instanceof Error ? err.message : "Ação ilegal de combate.",
          { status: 400, currentRevision: sess.revision },
        );
      }

      run.combat = applied.combat;

      if (
        run.vision?.stealthedUnits?.[combatant.id] &&
        (actionToRun.type === "attack" ||
          actionToRun.type === "full-attack" ||
          actionToRun.type === "charge" ||
          actionToRun.type === "cast" ||
          actionToRun.type === "eldritch-blast" ||
          actionToRun.type === "eldritch-glaive" ||
          actionToRun.type === "grapple-start" ||
          actionToRun.type === "grapple-pin" ||
          actionToRun.type === "grapple-hog-tie")
      ) {
        delete run.vision.stealthedUnits[combatant.id];
      }

      const syncedRun = syncRunAooClock(syncRunVisionMemory(run), campSettings, now);
      await tx
        .update(gmEncounterRun)
        .set({ data: syncedRun, updatedAt: now })
        .where(eq(gmEncounterRun.id, runRow.id));
      await syncCombatHeroVitalsTx(tx, grant.campaignId, syncedRun, nowIso);

      // Pós-ação: encerra automaticamente a lease de turno único quando turno/AoO/encontro termina
      const postCompletion = evaluatePostActionLeaseCompletion({
        lease: control.lease,
        prevRound,
        prevTurnIndex,
        wasPendingAoo,
        nextCombat: syncedRun.combat,
      });

      let nextLeaseStatus: GmPcControlLeaseRecord["status"] = control.lease.status;
      let leaseCompletedReason: string | null = null;
      if (postCompletion.shouldComplete) {
        nextLeaseStatus = "completed";
        leaseCompletedReason = postCompletion.reason ?? "turn_ended";
        await syncStalePcLeaseStatusTx(tx, {
          leaseId: control.lease.id,
          nextStatus: "completed",
          reason: leaseCompletedReason,
          now,
        });
        await appendGmSessionEventTx(tx, {
          campaignId: grant.campaignId,
          sessionId: sess.id,
          visibility: "public",
          kind: "system",
          actorUserId: principal.userId,
          summary: `Controle temporário de ${combatant.name} (${PC_LEASE_CONTROLLER_LABELS.copilot}) encerrado automaticamente (${leaseCompletedReason === "aoo_resolved" ? "reação resolvida" : leaseCompletedReason === "encounter_ended" ? "fim do encontro" : "fim do turno"}).`,
          payload: {
            source: "pc_control_lease",
            event: "completed",
            leaseId: control.lease.id,
            reason: leaseCompletedReason,
          },
        });
      }

      const newLogs = syncedRun.combat.log.slice(prevLogLen);
      const lastLog = newLogs[newLogs.length - 1];
      if (lastLog?.message) {
        await appendGmSessionEventTx(tx, {
          campaignId: grant.campaignId,
          sessionId: sess.id,
          visibility: "public",
          kind: "combat",
          actorUserId: principal.userId,
          summary: `[${PC_LEASE_CONTROLLER_LABELS.copilot} · ${combatant.name}] ${lastLog.message}`,
          payload: {
            ...(lastLog.actorId ? { actorId: lastLog.actorId } : {}),
            ...(lastLog.targetId ? { targetId: lastLog.targetId } : {}),
            controlAttribution: {
              mode: "copilot",
              leaseId: control.lease.id,
              combatantId: control.lease.combatantId,
              ownerUserId: control.lease.ownerUserId,
              actingUserId: principal.userId,
              clientId: principal.clientId,
              actionType: actionToRun.type,
            },
          },
        });
      }

      await appendGmSessionEventTx(tx, {
        campaignId: grant.campaignId,
        sessionId: sess.id,
        visibility: "gm-secret",
        kind: "system",
        actorUserId: principal.userId,
        summary: `[Copiloto PC ausente · ${combatant.name}] ${selection.description}${
          input.tacticalNotePrivate ? ` — Nota: ${input.tacticalNotePrivate}` : ""
        }`,
        payload: {
          source: "absent_pc_copilot",
          event: "absent_pc_action_executed",
          leaseId: control.lease.id,
          encounterRunId: runRow.id,
          combatantId: combatant.id,
          combatantName: combatant.name,
          ownerUserId: control.lease.ownerUserId,
          clientId: principal.clientId,
          grantId: grant.grantId,
          actionType: actionToRun.type,
          actionKey: selection.actionKey,
          actionDescription: selection.description,
          tacticalNotePrivate: input.tacticalNotePrivate ?? null,
          correlationId: principal.correlationId,
          round: prevRound,
          turnIndex: prevTurnIndex,
          logs: newLogs.map((l) => l.message),
        },
      });

      const nextRevision = sess.revision + 1;
      await tx
        .update(gmSession)
        .set({ revision: nextRevision, updatedAt: now })
        .where(eq(gmSession.id, sess.id));

      const receipt: Record<string, unknown> = {
        revision: nextRevision,
        leaseId: control.lease.id,
        combatantId: combatant.id,
        actionType: actionToRun.type,
        actionKey: selection.actionKey,
        bumped: applied.bumped,
      };
      await tx.insert(gmCommand).values({
        id: randomUUID(),
        campaignId: grant.campaignId,
        sessionId: sess.id,
        actorId: principal.userId,
        idempotencyKey: `coppc-${input.idempotencyKey}`.slice(0, 120),
        payloadHash,
        resultingRevision: nextRevision,
        receipt,
        createdAt: now,
      });

      const turnEnded =
        syncedRun.combat.round !== prevRound ||
        syncedRun.combat.turnIndex !== prevTurnIndex ||
        actionToRun.type === "end-turn";
      const actionsUsedThisTurn = turnEnded ? 0 : prevActionsCount + 1;

      let nextLegalActions: Array<{
        actionKey: string;
        type: CombatAction["type"];
        description: string;
        action: CombatAction;
      }> = [];

      const stillSameTurn =
        nextLeaseStatus === "active" &&
        syncedRun.combat.status === "active" &&
        !syncedRun.combat.pendingAoo &&
        !syncedRun.combat.pendingHellfireShield &&
        !hasBlockingPendingRolls(syncedRun.combat) &&
        syncedRun.combat.initiative.length > 0 &&
        currentActor(syncedRun.combat).id === combatant.id &&
        actionsUsedThisTurn < ABSENT_PLAYER_DEFAULT_MAX_ACTIONS_PER_TURN;

      if (stillSameTurn) {
        const updatedActor = syncedRun.combat.combatants.find((c) => c.id === combatant.id);
        if (updatedActor) {
          nextLegalActions = computeAbsentPcLegalActions({
            run: syncedRun,
            actor: updatedActor,
            ownerPref: control.ownerPreference,
            lease: control.lease,
            doors: syncedRun.customVisual?.doors,
          }).serializedLegalActions;
        }
      }

      const rawNextActive =
        syncedRun.combat.initiative.length > 0 ? currentActor(syncedRun.combat) : null;
      const updatedActorForPerc = syncedRun.combat.combatants.find(
        (c) => c.id === combatant.id,
      );
      const nextPerc = updatedActorForPerc
        ? buildAbsentPcPerceptionProjection({
            run: syncedRun,
            actor: updatedActorForPerc,
            doors: syncedRun.customVisual?.doors,
          })
        : selection.perception;
      const nextActivePerceived =
        rawNextActive !== null && nextPerc.perceivedCombatantIds.has(rawNextActive.id);

      return {
        resourceId: control.lease.id,
        payload: {
          ok: true,
          executedByEngine: true,
          scope: ABSENT_PLAYER_DELEGATE_SCOPE,
          campaignId: grant.campaignId,
          sessionId: sess.id,
          encounterRunId: runRow.id,
          leaseId: control.lease.id,
          leaseStatus: nextLeaseStatus,
          leaseCompletedReason,
          combatantId: combatant.id,
          combatantName: combatant.name,
          actionExecuted: {
            actionKey: selection.actionKey,
            type: actionToRun.type,
            description: selection.description,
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
          activeActorId: nextActivePerceived ? rawNextActive!.id : null,
          activeActorName: nextActivePerceived
            ? rawNextActive!.name
            : rawNextActive
              ? "Combatente oculto"
              : null,
          combatStatus: syncedRun.combat.status,
          actionsUsedThisTurn,
          maxActionsPerTurn: ABSENT_PLAYER_DEFAULT_MAX_ACTIONS_PER_TURN,
          nextLegalActions,
        },
      };
    },
  });
}

// =========================================================================
// 3) Resolução canônica de rolagem interativa pendente do PC ausente
// =========================================================================

export async function resolveAbsentPcPendingRollForMcp(
  principal: VerifiedMcpPrincipal,
  input: {
    campaignId: string;
    sessionId: string;
    encounterRunId: string;
    combatantId: string;
    rollRequestId: string;
    expectedRevision: number;
    expectedRollVersion?: number;
    idempotencyKey: string;
  },
): Promise<{ replay: boolean; payload: Record<string, unknown> }> {
  if (!isMcpAbsentPlayerCopilotEnabled()) {
    throw new McpDomainValidationError(
      "ABSENT_PC_COPILOT_DISABLED",
      "Controle de personagem ausente pelo Copiloto MCP está desligado neste ambiente (MCP_ABSENT_PLAYER_COPILOT_ENABLED).",
      { status: 503 },
    );
  }

  const payloadHash = hashPayload({
    sessionId: input.sessionId,
    encounterRunId: input.encounterRunId,
    combatantId: input.combatantId,
    rollRequestId: input.rollRequestId,
    expectedRevision: input.expectedRevision,
    expectedRollVersion: input.expectedRollVersion ?? null,
  });

  return runAuthorizedAbsentPlayerWriteTx<Record<string, unknown>>({
    principal,
    campaignId: input.campaignId,
    operation: "resolve_absent_pc_pending_roll",
    auditAction: "mcp.write.resolve_absent_pc_pending_roll",
    idempotencyKey: input.idempotencyKey,
    payloadHash,
    execute: async (tx, grant) => {
      const now = new Date();
      const nowMs = now.getTime();
      const nowIso = now.toISOString();

      await assertSessionCopilotReadEnabledTx(tx, grant.campaignId, input.sessionId, nowMs);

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
          "Sessão pausada pelo Mestre. Nenhuma rolagem de personagem ausente pode ser resolvida enquanto pausada.",
          { status: 409, currentRevision: sess.revision, phase: sess.phase },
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
          `A mesa avançou para a revisão ${sess.revision}. Chame get_absent_pc_turn_context antes de agir.`,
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

      const [camp] = await tx
        .select({ settings: gmCampaign.settings, status: gmCampaign.status })
        .from(gmCampaign)
        .where(eq(gmCampaign.id, grant.campaignId));
      if (!camp || camp.status === "archived") {
        throw new GmCampaignError("Campanha indisponível.", 404);
      }

      const run: GmEncounterRunData = structuredClone(runRow.data);
      const combatant = run.combat.combatants.find((c) => c.id === input.combatantId);
      if (!combatant) {
        throw new McpDomainValidationError(
          "COMBATANT_NOT_FOUND",
          `Combatente "${input.combatantId}" não existe no combate.`,
          { status: 404 },
        );
      }

      const lookup = findRollRequest(run.combat.interactiveRolls, input.rollRequestId);
      if (!lookup) {
        throw new McpDomainValidationError(
          "ROLL_NOT_FOUND",
          `Pedido de rolagem "${input.rollRequestId}" não encontrado neste encontro.`,
          { status: 404, currentRevision: sess.revision },
        );
      }
      const req = lookup.request;

      const ownerMember = combatant.ownerId
        ? await loadOwnerMemberContextTx(tx, {
            campaignId: grant.campaignId,
            sessionId: sess.id,
            sessionOpenedAt: sess.openedAt,
            ownerUserId: combatant.ownerId,
            nowMs,
          })
        : null;

      const runLeases = await loadActivePcLeasesForRunTx(
        tx,
        {
          campaignId: grant.campaignId,
          sessionId: sess.id,
          encounterRunId: runRow.id,
        },
        { forUpdate: true },
      );
      const activeLease =
        runLeases.find((l) => l.combatantId === combatant.id) ?? null;

      const rollAuthz = authorizeAbsentPcRollResolution({
        featureEnabled: true,
        principalUserId: principal.userId,
        principalClientId: principal.clientId,
        grant,
        campaignId: grant.campaignId,
        sessionId: sess.id,
        sessionPhase: sess.phase,
        activeRunId: sess.activeRunId,
        encounterRunId: runRow.id,
        combat: run.combat,
        nowMs,
        targetCombatant: combatant,
        campaignAbsencePolicy: normalizeCampaignAbsencePolicy(
          camp.settings?.absenceControlPolicy,
        ),
        ownerMember,
        activeLease,
        request: req,
        expectedRollVersion: input.expectedRollVersion,
      });

      if (!rollAuthz.authorized) {
        throwForRejectedResolution(rollAuthz, { currentRevision: sess.revision });
      }

      // Pedido já liquidado: devolve resultado idempotente sem segunda rolagem
      if (rollAuthz.alreadyResolved) {
        return {
          resourceId: rollAuthz.lease.id,
          payload: {
            ok: true,
            executedByEngine: false,
            alreadyResolved: true,
            scope: ABSENT_PLAYER_DELEGATE_SCOPE,
            campaignId: grant.campaignId,
            sessionId: sess.id,
            encounterRunId: runRow.id,
            leaseId: rollAuthz.lease.id,
            leaseStatus: rollAuthz.lease.status,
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

      const campSettings = camp.settings;
      const partyBuilds = await loadPartyBuildsForCampaignTx(tx, grant.campaignId);
      const prevRound = run.combat.round;
      const prevTurnIndex = run.combat.turnIndex;
      const wasInitiativePhase = run.combat.interactiveRolls?.phase === "initiative";
      const wasOwnTurn =
        !wasInitiativePhase &&
        run.combat.initiative.length > 0 &&
        currentActor(run.combat).id === combatant.id;

      const applyOpts: ApplyActionOptions = {
        aooMode: "prompt",
        shouldPromptAoo: (reactor) => {
          if (reactor.team === "party" && reactor.ownerId) return true;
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
        rollResolvedByUserId: principal.userId,
        nowMs,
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
        partyBuilds,
        applyOpts,
      });
      run.combat = applied.combat;

      const syncedRun = syncRunAooClock(syncRunVisionMemory(run), campSettings, now);
      await tx
        .update(gmEncounterRun)
        .set({ data: syncedRun, updatedAt: now })
        .where(eq(gmEncounterRun.id, runRow.id));
      await syncCombatHeroVitalsTx(tx, grant.campaignId, syncedRun, nowIso);

      const postRoll = evaluatePostRollAbsentPcLeaseCompletion({
        lease: rollAuthz.lease,
        combatantId: combatant.id,
        prevRound,
        prevTurnIndex,
        wasInitiativePhase,
        wasOwnTurn,
        nextCombat: syncedRun.combat,
      });

      let nextLeaseStatus: GmPcControlLeaseRecord["status"] = rollAuthz.lease.status;
      let leaseCompletedReason: string | null = null;
      if (postRoll.shouldComplete) {
        nextLeaseStatus = "completed";
        leaseCompletedReason = postRoll.reason ?? "roll_resolved";
        await syncStalePcLeaseStatusTx(tx, {
          leaseId: rollAuthz.lease.id,
          nextStatus: "completed",
          reason: leaseCompletedReason,
          now,
        });
      }

      const resolvedLookup = findRollRequest(syncedRun.combat.interactiveRolls, req.id);
      const resolved = resolvedLookup?.request;
      const newLogs = syncedRun.combat.log.slice(prevLogLen);

      for (const ev of newLogs) {
        const basePayload = buildCombatRollEventPayload(ev, syncedRun.combat, {
          resolutionSource: ev.resolutionSource ?? "delegated",
        });
        await appendGmSessionEventTx(tx, {
          campaignId: grant.campaignId,
          sessionId: sess.id,
          visibility: "public",
          kind: "combat",
          actorUserId: principal.userId,
          summary: `[${PC_LEASE_CONTROLLER_LABELS.copilot} · ${req.actorName}] ${ev.message}`,
          payload: {
            ...(basePayload ?? {}),
            controlAttribution: {
              mode: "copilot",
              leaseId: rollAuthz.lease.id,
              combatantId: rollAuthz.lease.combatantId,
              ownerUserId: rollAuthz.lease.ownerUserId,
              actingUserId: principal.userId,
              clientId: principal.clientId,
              actionType: "resolve-roll",
            },
          },
        });
      }

      await appendGmSessionEventTx(tx, {
        campaignId: grant.campaignId,
        sessionId: sess.id,
        visibility: "gm-secret",
        kind: "system",
        actorUserId: principal.userId,
        summary: `[Copiloto PC ausente · ${req.actorName}] Rolagem canônica (${req.title}) resolvida via MCP.`,
        payload: {
          source: "absent_pc_copilot",
          event: "absent_pc_pending_roll_resolved",
          leaseId: rollAuthz.lease.id,
          encounterRunId: runRow.id,
          rollRequestId: req.id,
          actorId: req.actorId,
          ownerUserId: rollAuthz.lease.ownerUserId,
          clientId: principal.clientId,
          grantId: grant.grantId,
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
        leaseId: rollAuthz.lease.id,
        rollRequestId: req.id,
        actorId: req.actorId,
      };
      await tx.insert(gmCommand).values({
        id: randomUUID(),
        campaignId: grant.campaignId,
        sessionId: sess.id,
        actorId: principal.userId,
        idempotencyKey: `coppcroll-${input.idempotencyKey}`.slice(0, 120),
        payloadHash,
        resultingRevision: nextRevision,
        receipt,
        createdAt: now,
      });

      const remainingPendingRolls = (syncedRun.combat.interactiveRolls?.pending ?? [])
        .filter((p) => p.status === "pending" && p.actorId === combatant.id)
        .map((p) => ({
          rollRequestId: p.id,
          kind: p.kind,
          actorId: p.actorId,
          actorName: p.actorName,
          title: p.title,
          version: p.version,
        }));

      return {
        resourceId: rollAuthz.lease.id,
        payload: {
          ok: true,
          executedByEngine: true,
          alreadyResolved: false,
          scope: ABSENT_PLAYER_DELEGATE_SCOPE,
          campaignId: grant.campaignId,
          sessionId: sess.id,
          encounterRunId: runRow.id,
          leaseId: rollAuthz.lease.id,
          leaseStatus: nextLeaseStatus,
          leaseCompletedReason,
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
          remainingPendingRolls,
        },
      };
    },
  });
}

export interface AuthorizedAbsentPcCopilotClientView {
  clientId: string;
  clientName: string;
  grantId: string;
  expiresAt: string;
}

/**
 * Lista apenas os clientes OAuth ativos do Mestre nesta campanha que possuem
 * consentimento + grant ativo com o escopo independente `session:combat:delegate:absent-player`.
 */
export async function listAuthorizedAbsentPcCopilotClientsForCampaign(
  gmUserId: string,
  campaignId: string,
): Promise<AuthorizedAbsentPcCopilotClientView[]> {
  if (!isMcpAbsentPlayerCopilotEnabled()) return [];
  const now = new Date();
  const resource = getMcpResourceUrl();
  try {
    const [member] = await db
      .select({ role: gmMember.role, status: gmMember.status })
      .from(gmMember)
      .where(
        and(
          eq(gmMember.campaignId, campaignId),
          eq(gmMember.userId, gmUserId),
          eq(gmMember.status, "active"),
        ),
      )
      .limit(1);
    if (!member || member.role !== "gm") return [];

    const grants = await db
      .select({
        grantId: gmCopilotGrant.id,
        clientId: gmCopilotGrant.clientId,
        scopes: gmCopilotGrant.scopes,
        expiresAt: gmCopilotGrant.expiresAt,
      })
      .from(gmCopilotGrant)
      .where(
        and(
          eq(gmCopilotGrant.userId, gmUserId),
          eq(gmCopilotGrant.campaignId, campaignId),
          eq(gmCopilotGrant.resource, resource),
          isNull(gmCopilotGrant.revokedAt),
          gt(gmCopilotGrant.expiresAt, now),
        ),
      )
      .orderBy(desc(gmCopilotGrant.createdAt));

    const eligibleGrants = grants.filter((g) =>
      (g.scopes as readonly string[]).includes(ABSENT_PLAYER_DELEGATE_SCOPE),
    );
    if (eligibleGrants.length === 0) return [];

    const results: AuthorizedAbsentPcCopilotClientView[] = [];
    const seenClientIds = new Set<string>();
    for (const grant of eligibleGrants) {
      if (seenClientIds.has(grant.clientId)) continue;
      const [clientRow] = await db
        .select({
          clientId: oauthClient.clientId,
          name: oauthClient.name,
          disabled: oauthClient.disabled,
        })
        .from(oauthClient)
        .where(eq(oauthClient.clientId, grant.clientId))
        .limit(1);
      if (!clientRow || clientRow.disabled) continue;

      const [consentRow] = await db
        .select({ scopes: oauthConsent.scopes })
        .from(oauthConsent)
        .where(
          and(
            eq(oauthConsent.userId, gmUserId),
            eq(oauthConsent.clientId, grant.clientId),
          ),
        )
        .limit(1);
      if (!consentRow || !(consentRow.scopes ?? []).includes(ABSENT_PLAYER_DELEGATE_SCOPE)) {
        continue;
      }

      seenClientIds.add(grant.clientId);
      results.push({
        clientId: clientRow.clientId,
        clientName: clientRow.name ?? clientRow.clientId,
        grantId: grant.grantId,
        expiresAt: grant.expiresAt.toISOString(),
      });
    }
    return results;
  } catch (err) {
    if (isMissingRelationError(err)) return [];
    throw err;
  }
}
