import { randomUUID } from "node:crypto";
import { and, desc, eq, gt, gte, inArray, isNull, lt, ne, sql } from "drizzle-orm";
import type { JWTPayload } from "jose";
import { db } from "@/lib/db/client";
import {
  character,
  gmCampaign,
  gmCopilotAuditLog,
  gmCopilotCombatDelegation,
  gmCopilotDraft,
  gmCopilotGrant,
  gmCopilotIdempotency,
  gmCopilotProposal,
  gmHero,
  gmHeroGrimoirePermission,
  gmHeroShopPermission,
  gmMember,
  mcpCampaignHeroGrant,
  mcpCharacterGrant,
  mcpGrimoireIdempotency,
  mcpGrimoireQuote,
  mcpShopCartQuote,
  mcpShopIdempotency,
  oauthAccessToken,
  oauthClient,
  oauthConsent,
  oauthRefreshToken,
  user,
  type GmCopilotAuditOutcome,
  type McpCampaignHeroAccessMode,
} from "@/lib/db/schema";
import {
  normalizeCampaignHeroScopes,
  normalizeCampaignTableScopes,
  normalizeCharacterGlobalScopes,
  normalizeGmCopilotScopes,
  parseSpaceDelimitedScopes,
  type CampaignHeroScope,
  type CharacterGlobalScope,
  type GmCopilotScope,
} from "@/lib/game/gm-copilot/scopes";
import { formatClassSummaryPt } from "@/lib/game/multiclass";
import { lockMcpPrincipalClientTx } from "@/lib/server/economy-locks";
import { GmCampaignError } from "@/lib/server/gm-campaign/errors";
import {
  getMcpReadRateLimitPerMin,
  getMcpResourceUrl,
  getMcpWriteRateLimitPerMin,
  isMcpAllowedForUser,
  isMcpEnabled,
  MCP_AUDIT_RETENTION_DAYS,
  MCP_IDEMPOTENCY_TTL_MS,
} from "./config";

export class McpAuthzError extends Error {
  constructor(
    message: string,
    readonly code:
      | "MCP_DISABLED"
      | "LIVE_SESSION_DISABLED"
      | "DELEGATED_COMBAT_DISABLED"
      | "SESSION_COPILOT_DISABLED"
      | "USER_NOT_ALLOWED"
      | "INVALID_TOKEN"
      | "INSUFFICIENT_SCOPE"
      | "GRANT_NOT_FOUND"
      | "ROLE_REVOKED"
      | "RATE_LIMITED",
    readonly status: number,
    readonly missingScopes?: readonly string[],
  ) {
    super(message);
    this.name = "McpAuthzError";
  }
}

export interface VerifiedMcpPrincipal {
  userId: string;
  clientId: string;
  tokenScopes: ReadonlySet<string>;
  resource: string;
  correlationId: string;
  origin: string | null;
}

export interface AuthorizedCampaignGrant {
  grantId: string;
  campaignId: string;
  campaignTitle: string;
  campaignDescription: string;
  campaignStatus: "draft" | "active" | "archived";
  scopes: GmCopilotScope[];
  expiresAt: string;
  lastUsedAt: string | null;
}

export function sanitizeOriginForAudit(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    return new URL(raw).origin.slice(0, 120);
  } catch {
    return "invalid-origin";
  }
}

export function extractPrincipalFromJwtClaims(
  claims: JWTPayload,
  origin?: string | null,
): VerifiedMcpPrincipal {
  const sub = typeof claims.sub === "string" && claims.sub.trim() ? claims.sub.trim() : null;
  const azp =
    typeof claims.azp === "string" && claims.azp.trim()
      ? claims.azp.trim()
      : typeof (claims as Record<string, unknown>).client_id === "string" &&
          String((claims as Record<string, unknown>).client_id).trim()
        ? String((claims as Record<string, unknown>).client_id).trim()
        : null;

  if (!sub || !azp) {
    throw new McpAuthzError(
      "Token de acesso inválido: subject ou cliente ausente.",
      "INVALID_TOKEN",
      401,
    );
  }

  const expectedResource = getMcpResourceUrl();
  const aud = claims.aud;
  const audMatches =
    typeof aud === "string"
      ? aud === expectedResource
      : Array.isArray(aud) && aud.includes(expectedResource);
  if (!audMatches) {
    throw new McpAuthzError(
      "Token não vinculado ao recurso MCP do DVinte.",
      "INVALID_TOKEN",
      401,
    );
  }

  const rawScope =
    typeof claims.scope === "string"
      ? claims.scope
      : Array.isArray((claims as Record<string, unknown>).scp)
        ? ((claims as Record<string, unknown>).scp as string[]).join(" ")
        : "";
  const tokenScopes = new Set(parseSpaceDelimitedScopes(rawScope));

  return {
    userId: sub,
    clientId: azp,
    tokenScopes,
    resource: expectedResource,
    correlationId: randomUUID(),
    origin: sanitizeOriginForAudit(origin),
  };
}

export type CopilotDbTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function writeCopilotAuditLogTx(
  tx: CopilotDbTx,
  entry: {
    correlationId: string;
    userId: string;
    clientId: string;
    campaignId?: string | null;
    action: string;
    origin?: string | null;
    resourceId?: string | null;
    outcome: GmCopilotAuditOutcome;
    errorCode?: string | null;
  },
): Promise<void> {
  await tx.insert(gmCopilotAuditLog).values({
    id: randomUUID(),
    correlationId: entry.correlationId,
    userId: entry.userId,
    clientId: entry.clientId,
    campaignId: entry.campaignId ?? null,
    action: entry.action,
    origin: sanitizeOriginForAudit(entry.origin),
    resourceId: entry.resourceId ?? null,
    outcome: entry.outcome,
    errorCode: entry.errorCode ?? null,
  });
}

export async function writeCopilotAuditLog(entry: {
  correlationId: string;
  userId: string;
  clientId: string;
  campaignId?: string | null;
  action: string;
  origin?: string | null;
  resourceId?: string | null;
  outcome: GmCopilotAuditOutcome;
  errorCode?: string | null;
}): Promise<void> {
  try {
    await db.insert(gmCopilotAuditLog).values({
      id: randomUUID(),
      correlationId: entry.correlationId,
      userId: entry.userId,
      clientId: entry.clientId,
      campaignId: entry.campaignId ?? null,
      action: entry.action,
      origin: sanitizeOriginForAudit(entry.origin),
      resourceId: entry.resourceId ?? null,
      outcome: entry.outcome,
      errorCode: entry.errorCode ?? null,
    });
  } catch {
    // Auditoria não deve expor detalhes internos nem derrubar respostas de erro sanitizadas.
  }
}

export async function enforceServerlessRateLimitTx(
  tx: CopilotDbTx,
  userId: string,
  clientId: string,
  kind: "read" | "write",
): Promise<void> {
  const limit =
    kind === "write" ? getMcpWriteRateLimitPerMin() : getMcpReadRateLimitPerMin();
  const windowStart = new Date(Date.now() - 60_000);
  const actionPrefix = kind === "write" ? "mcp.write." : "mcp.read.";

  if (kind === "write") {
    const rlLockKey = `mcp-rl|${userId}|${clientId}|${kind}`;
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${rlLockKey}, 0))`);
  }

  const [row] = await tx
    .select({ count: sql<number>`count(*)::int` })
    .from(gmCopilotAuditLog)
    .where(
      and(
        eq(gmCopilotAuditLog.userId, userId),
        eq(gmCopilotAuditLog.clientId, clientId),
        gte(gmCopilotAuditLog.createdAt, windowStart),
        sql`${gmCopilotAuditLog.action} LIKE ${`${actionPrefix}%`}`,
      ),
    );

  if ((row?.count ?? 0) >= limit) {
    throw new McpAuthzError(
      "Limite de solicitações por minuto excedido para esta conexão MCP. Aguarde alguns segundos.",
      "RATE_LIMITED",
      429,
    );
  }
}

export async function enforceServerlessRateLimit(
  userId: string,
  clientId: string,
  kind: "read" | "write",
): Promise<void> {
  const limit =
    kind === "write" ? getMcpWriteRateLimitPerMin() : getMcpReadRateLimitPerMin();
  const windowStart = new Date(Date.now() - 60_000);
  const actionPrefix = kind === "write" ? "mcp.write." : "mcp.read.";

  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(gmCopilotAuditLog)
    .where(
      and(
        eq(gmCopilotAuditLog.userId, userId),
        eq(gmCopilotAuditLog.clientId, clientId),
        gte(gmCopilotAuditLog.createdAt, windowStart),
        sql`${gmCopilotAuditLog.action} LIKE ${`${actionPrefix}%`}`,
      ),
    );

  if ((row?.count ?? 0) >= limit) {
    throw new McpAuthzError(
      "Limite de solicitações por minuto excedido para esta conexão MCP. Aguarde alguns segundos.",
      "RATE_LIMITED",
      429,
    );
  }
}

export interface VerifiedPilotAccessContext {
  userId: string;
  email: string | null;
  consentedScopes: Set<string>;
}

export async function verifyUserAndPilotAccessTx(
  tx: CopilotDbTx,
  principal: VerifiedMcpPrincipal,
  options?: { lockShare?: boolean },
): Promise<VerifiedPilotAccessContext> {
  if (!isMcpEnabled()) {
    throw new McpAuthzError("Servidor MCP indisponível.", "MCP_DISABLED", 503);
  }

  const [userRow] = await tx
    .select({ id: user.id, email: user.email })
    .from(user)
    .where(eq(user.id, principal.userId));

  if (!userRow || !isMcpAllowedForUser(userRow.id, userRow.email)) {
    throw new McpAuthzError(
      "Acesso ao Copiloto MCP não habilitado para esta conta.",
      "USER_NOT_ALLOWED",
      403,
    );
  }

  // Confirma que o cliente OAuth ainda existe, não está desabilitado e mantém consentimento ativo.
  const [clientRow] = await tx
    .select({ clientId: oauthClient.clientId, disabled: oauthClient.disabled })
    .from(oauthClient)
    .where(eq(oauthClient.clientId, principal.clientId));
  if (!clientRow || clientRow.disabled) {
    throw new McpAuthzError(
      "Conexão de cliente MCP revogada ou desabilitada.",
      "GRANT_NOT_FOUND",
      401,
    );
  }

  const consentQuery = tx
    .select({ id: oauthConsent.id, scopes: oauthConsent.scopes })
    .from(oauthConsent)
    .where(
      and(
        eq(oauthConsent.userId, principal.userId),
        eq(oauthConsent.clientId, principal.clientId),
      ),
    );
  const [consentRow] = options?.lockShare
    ? await consentQuery.for("share")
    : await consentQuery;
  if (!consentRow) {
    throw new McpAuthzError(
      "Consentimento OAuth revogado. Reautorize a conexão no DVinte.",
      "GRANT_NOT_FOUND",
      401,
    );
  }

  return {
    userId: userRow.id,
    email: userRow.email,
    consentedScopes: new Set(consentRow.scopes ?? []),
  };
}

export async function verifyUserAndPilotAccess(
  principal: VerifiedMcpPrincipal,
): Promise<VerifiedPilotAccessContext> {
  if (!isMcpEnabled()) {
    throw new McpAuthzError("Servidor MCP indisponível.", "MCP_DISABLED", 503);
  }

  const [userRow] = await db
    .select({ id: user.id, email: user.email })
    .from(user)
    .where(eq(user.id, principal.userId));

  if (!userRow || !isMcpAllowedForUser(userRow.id, userRow.email)) {
    throw new McpAuthzError(
      "Acesso ao Copiloto MCP não habilitado para esta conta.",
      "USER_NOT_ALLOWED",
      403,
    );
  }

  // Confirma que o cliente OAuth ainda existe, não está desabilitado e mantém consentimento ativo.
  const [clientRow] = await db
    .select({ clientId: oauthClient.clientId, disabled: oauthClient.disabled })
    .from(oauthClient)
    .where(eq(oauthClient.clientId, principal.clientId));
  if (!clientRow || clientRow.disabled) {
    throw new McpAuthzError(
      "Conexão de cliente MCP revogada ou desabilitada.",
      "GRANT_NOT_FOUND",
      401,
    );
  }

  const [consentRow] = await db
    .select({ id: oauthConsent.id, scopes: oauthConsent.scopes })
    .from(oauthConsent)
    .where(
      and(
        eq(oauthConsent.userId, principal.userId),
        eq(oauthConsent.clientId, principal.clientId),
      ),
    );
  if (!consentRow) {
    throw new McpAuthzError(
      "Consentimento OAuth revogado. Reautorize a conexão no DVinte.",
      "GRANT_NOT_FOUND",
      401,
    );
  }

  return {
    userId: userRow.id,
    email: userRow.email,
    consentedScopes: new Set(consentRow.scopes ?? []),
  };
}

/**
 * Valida acesso MCP para listar campanhas autorizadas (sem campaignId fixo).
 * Retorna apenas campanhas com grant ativo, não revogado, não expirado, com escopo (token ∩ consent ∩ grant) e role GM vigente.
 */
export async function listAuthorizedCampaignsForPrincipal(
  principal: VerifiedMcpPrincipal,
  requiredScope: GmCopilotScope = "campaign:read",
): Promise<AuthorizedCampaignGrant[]> {
  const { consentedScopes } = await verifyUserAndPilotAccess(principal);
  if (!principal.tokenScopes.has(requiredScope) || !consentedScopes.has(requiredScope)) {
    throw new McpAuthzError(
      `Escopo insuficiente: requer "${requiredScope}".`,
      "INSUFFICIENT_SCOPE",
      403,
      [requiredScope],
    );
  }
  await enforceServerlessRateLimit(principal.userId, principal.clientId, "read");

  const now = new Date();
  const rows = await db
    .select({
      grantId: gmCopilotGrant.id,
      campaignId: gmCampaign.id,
      campaignTitle: gmCampaign.title,
      campaignDescription: gmCampaign.description,
      campaignStatus: gmCampaign.status,
      scopes: gmCopilotGrant.scopes,
      expiresAt: gmCopilotGrant.expiresAt,
      lastUsedAt: gmCopilotGrant.lastUsedAt,
    })
    .from(gmCopilotGrant)
    .innerJoin(gmCampaign, eq(gmCampaign.id, gmCopilotGrant.campaignId))
    .innerJoin(
      gmMember,
      and(
        eq(gmMember.campaignId, gmCopilotGrant.campaignId),
        eq(gmMember.userId, gmCopilotGrant.userId),
        eq(gmMember.role, "gm"),
        eq(gmMember.status, "active"),
      ),
    )
    .where(
      and(
        eq(gmCopilotGrant.userId, principal.userId),
        eq(gmCopilotGrant.clientId, principal.clientId),
        eq(gmCopilotGrant.resource, principal.resource),
        isNull(gmCopilotGrant.revokedAt),
        gt(gmCopilotGrant.expiresAt, now),
      ),
    )
    .orderBy(desc(gmCampaign.updatedAt));

  return rows
    .filter((row) => {
      const effective = row.scopes.filter(
        (s) => principal.tokenScopes.has(s) && consentedScopes.has(s),
      );
      return effective.includes(requiredScope);
    })
    .map((row) => ({
      grantId: row.grantId,
      campaignId: row.campaignId,
      campaignTitle: row.campaignTitle,
      campaignDescription: row.campaignDescription,
      campaignStatus: row.campaignStatus,
      scopes: row.scopes.filter(
        (s) => principal.tokenScopes.has(s) && consentedScopes.has(s),
      ),
      expiresAt: row.expiresAt.toISOString(),
      lastUsedAt: row.lastUsedAt ? row.lastUsedAt.toISOString() : null,
    }));
}

/**
 * Valida acesso MCP para uma campanha específica DENTRO da transação de leitura/escrita.
 * Garante serialização com revogação concorrente (FOR SHARE em oauth_consent + FOR UPDATE em gm_copilot_grant + FOR SHARE em gm_member),
 * revalidação de escopos vigentes no consentimento OAuth, interseção (token ∩ consent ∩ grant) e rate limit atômico.
 */
export async function requireAuthorizedCampaignGrantTx(
  tx: CopilotDbTx,
  principal: VerifiedMcpPrincipal,
  campaignId: string,
  requiredScope: GmCopilotScope,
  kind: "read" | "write",
): Promise<AuthorizedCampaignGrant> {
  const { consentedScopes } = await verifyUserAndPilotAccessTx(tx, principal, {
    lockShare: kind === "write",
  });

  if (!principal.tokenScopes.has(requiredScope) || !consentedScopes.has(requiredScope)) {
    throw new McpAuthzError(
      `Escopo insuficiente no token ou consentimento OAuth: requer "${requiredScope}".`,
      "INSUFFICIENT_SCOPE",
      403,
      [requiredScope],
    );
  }

  const now = new Date();
  const grantQuery = tx
    .select({
      grantId: gmCopilotGrant.id,
      campaignId: gmCopilotGrant.campaignId,
      scopes: gmCopilotGrant.scopes,
      expiresAt: gmCopilotGrant.expiresAt,
      lastUsedAt: gmCopilotGrant.lastUsedAt,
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

  const [campaignRow] = await tx
    .select({
      id: gmCampaign.id,
      title: gmCampaign.title,
      description: gmCampaign.description,
      status: gmCampaign.status,
    })
    .from(gmCampaign)
    .where(eq(gmCampaign.id, campaignId));
  if (!campaignRow) {
    throw new McpAuthzError("Campanha não encontrada.", "GRANT_NOT_FOUND", 403);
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

  if (!memberRow || memberRow.role !== "gm" || memberRow.status !== "active") {
    throw new McpAuthzError(
      "Você não possui papel ativo de Mestre nesta campanha.",
      "ROLE_REVOKED",
      403,
    );
  }

  const effectiveScopes = grantRow.scopes.filter(
    (s) => principal.tokenScopes.has(s) && consentedScopes.has(s),
  );
  if (!effectiveScopes.includes(requiredScope)) {
    throw new McpAuthzError(
      `A autorização desta campanha não inclui o escopo "${requiredScope}".`,
      "INSUFFICIENT_SCOPE",
      403,
      [requiredScope],
    );
  }

  await enforceServerlessRateLimitTx(tx, principal.userId, principal.clientId, kind);

  await tx
    .update(gmCopilotGrant)
    .set({ lastUsedAt: now, updatedAt: now })
    .where(eq(gmCopilotGrant.id, grantRow.grantId));

  return {
    grantId: grantRow.grantId,
    campaignId: campaignRow.id,
    campaignTitle: campaignRow.title,
    campaignDescription: campaignRow.description,
    campaignStatus: campaignRow.status,
    scopes: effectiveScopes,
    expiresAt: grantRow.expiresAt.toISOString(),
    lastUsedAt: now.toISOString(),
  };
}

/**
 * Valida acesso MCP para uma campanha específica (wrapper em transação própria).
 * Garante revogação imediata (mesmo com JWT não expirado), escopo (token ∩ grant) e role GM vigente.
 */
export async function requireAuthorizedCampaignGrant(
  principal: VerifiedMcpPrincipal,
  campaignId: string,
  requiredScope: GmCopilotScope,
  kind: "read" | "write",
): Promise<AuthorizedCampaignGrant> {
  return db.transaction((tx) =>
    requireAuthorizedCampaignGrantTx(tx, principal, campaignId, requiredScope, kind),
  );
}

/**
 * Executa uma mutação MCP em transação única e atômica:
 * 1) Revalida grant, consentimento OAuth, papel GM ativo, escopo e rate limit DENTRO da transação (com locks)
 * 2) Serializa idempotência por (userId, clientId, campaignId, operation, idempotencyKey) via pg_advisory_xact_lock
 * 3) Em replay válido (não expirado), garante que o grant continua ativo e retorna o payload original sem duplicar
 * 4) Em conflito de payload na mesma chave, lança IDEMPOTENCY_CONFLICT (409)
 * 5) Persiste domínio + recibo de idempotência + auditoria ok atomicamente
 */
export async function runAuthorizedIdempotentWriteTx<
  T extends Record<string, unknown>,
>(input: {
  principal: VerifiedMcpPrincipal;
  campaignId: string;
  requiredScope: GmCopilotScope;
  operation: string;
  auditAction: string;
  idempotencyKey: string;
  payloadHash: string;
  execute: (
    tx: CopilotDbTx,
    grant: AuthorizedCampaignGrant,
  ) => Promise<{ resourceId: string; payload: T }>;
}): Promise<{ replay: boolean; resourceId: string | null; payload: T }> {
  const {
    principal,
    campaignId,
    requiredScope,
    operation,
    auditAction,
    idempotencyKey,
    payloadHash,
    execute,
  } = input;
  const lockKey = `${principal.userId}|${principal.clientId}|${campaignId}|${operation}|${idempotencyKey}`;

  return db.transaction(async (tx) => {
    const grant = await requireAuthorizedCampaignGrantTx(
      tx,
      principal,
      campaignId,
      requiredScope,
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
      // Recibo expirado: remove e permite nova execução sob o grant ativo já verificado.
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

// =========================================================================
// Gestão de conexões e grants pela UI web autenticada (/mesa/conexoes-ia)
// =========================================================================

export interface CopilotGrantView {
  id: string;
  clientId: string;
  clientName: string;
  campaignId: string;
  campaignTitle: string;
  scopes: GmCopilotScope[];
  expiresAt: string;
  revokedAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
  active: boolean;
}

export interface CopilotCharacterGrantView {
  id: string;
  clientId: string;
  clientName: string;
  characterId: string;
  characterName: string;
  scopes: CharacterGlobalScope[];
  expiresAt: string;
  revokedAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
  active: boolean;
}

export interface CopilotCampaignHeroGrantView {
  id: string;
  clientId: string;
  clientName: string;
  campaignId: string;
  campaignTitle: string;
  heroId: string;
  heroName: string;
  accessMode: McpCampaignHeroAccessMode;
  scopes: CampaignHeroScope[];
  expiresAt: string;
  revokedAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
  active: boolean;
}

export interface CopilotConnectionSummary {
  clientId: string;
  clientName: string;
  clientUri: string | null;
  hasActiveOAuthConsent: boolean;
  oauthConsentScopes: string[];
  grants: CopilotGrantView[];
  characterGrants: CopilotCharacterGrantView[];
  campaignHeroGrants: CopilotCampaignHeroGrantView[];
}

export async function listUserCopilotOverview(userId: string, email?: string | null) {
  const mcpEnabled = isMcpEnabled();
  const mcpAllowed = isMcpAllowedForUser(userId, email);
  const resourceUrl = getMcpResourceUrl();
  const now = new Date();

  const gmCampaignRows = await db
    .select({
      id: gmCampaign.id,
      title: gmCampaign.title,
      status: gmCampaign.status,
      updatedAt: gmCampaign.updatedAt,
    })
    .from(gmMember)
    .innerJoin(gmCampaign, eq(gmCampaign.id, gmMember.campaignId))
    .where(
      and(
        eq(gmMember.userId, userId),
        eq(gmMember.role, "gm"),
        eq(gmMember.status, "active"),
      ),
    )
    .orderBy(desc(gmCampaign.updatedAt));

  const globalCharRows = await db
    .select({
      id: character.id,
      name: character.name,
      level: character.level,
      build: character.build,
      updatedAt: character.updatedAt,
    })
    .from(character)
    .where(and(eq(character.ownerId, userId), isNull(character.deletedAt)))
    .orderBy(desc(character.updatedAt));

  const ownCampaignHeroRows = await db
    .select({
      heroId: gmHero.id,
      heroName: gmHero.name,
      level: gmHero.level,
      build: gmHero.build,
      campaignId: gmCampaign.id,
      campaignTitle: gmCampaign.title,
      campaignStatus: gmCampaign.status,
      ownerId: gmHero.ownerId,
      memberRole: gmMember.role,
    })
    .from(gmHero)
    .innerJoin(gmCampaign, eq(gmCampaign.id, gmHero.campaignId))
    .innerJoin(
      gmMember,
      and(
        eq(gmMember.campaignId, gmHero.campaignId),
        eq(gmMember.userId, userId),
        eq(gmMember.status, "active"),
      ),
    )
    .where(
      and(
        eq(gmHero.ownerId, userId),
        eq(gmHero.status, "active"),
        isNull(gmHero.archivedAt),
      ),
    )
    .orderBy(desc(gmHero.updatedAt));

  const gmPermittedHeroRows = await db
    .select({
      permissionId: gmHeroShopPermission.id,
      heroId: gmHero.id,
      heroName: gmHero.name,
      level: gmHero.level,
      build: gmHero.build,
      campaignId: gmCampaign.id,
      campaignTitle: gmCampaign.title,
      campaignStatus: gmCampaign.status,
      ownerId: gmHero.ownerId,
      allowRead: gmHeroShopPermission.allowRead,
      allowWrite: gmHeroShopPermission.allowWrite,
      maxCartGp: gmHeroShopPermission.maxCartGp,
      expiresAt: gmHeroShopPermission.expiresAt,
    })
    .from(gmHeroShopPermission)
    .innerJoin(gmHero, eq(gmHero.id, gmHeroShopPermission.heroId))
    .innerJoin(gmCampaign, eq(gmCampaign.id, gmHeroShopPermission.campaignId))
    .innerJoin(
      gmMember,
      and(
        eq(gmMember.campaignId, gmHeroShopPermission.campaignId),
        eq(gmMember.userId, userId),
        eq(gmMember.role, "gm"),
        eq(gmMember.status, "active"),
      ),
    )
    .where(
      and(
        isNull(gmHeroShopPermission.revokedAt),
        gt(gmHeroShopPermission.expiresAt, now),
        eq(gmHero.status, "active"),
        isNull(gmHero.archivedAt),
        eq(gmHero.ownerId, gmHeroShopPermission.ownerUserId),
        eq(gmHeroShopPermission.allowRead, true),
        sql`EXISTS (SELECT 1 FROM ${gmMember} AS target_member WHERE target_member.campaign_id = ${gmHero.campaignId} AND target_member.user_id = ${gmHero.ownerId} AND target_member.status = 'active')`,
      ),
    )
    .orderBy(desc(gmHeroShopPermission.updatedAt))
    .catch(() => []);

  const ownerShopPermissionRows = await db
    .select({
      id: gmHeroShopPermission.id,
      campaignId: gmHeroShopPermission.campaignId,
      campaignTitle: gmCampaign.title,
      heroId: gmHeroShopPermission.heroId,
      heroName: gmHero.name,
      allowRead: gmHeroShopPermission.allowRead,
      allowWrite: gmHeroShopPermission.allowWrite,
      maxCartGp: gmHeroShopPermission.maxCartGp,
      expiresAt: gmHeroShopPermission.expiresAt,
      revokedAt: gmHeroShopPermission.revokedAt,
      createdAt: gmHeroShopPermission.createdAt,
    })
    .from(gmHeroShopPermission)
    .innerJoin(gmHero, eq(gmHero.id, gmHeroShopPermission.heroId))
    .innerJoin(gmCampaign, eq(gmCampaign.id, gmHeroShopPermission.campaignId))
    .where(and(eq(gmHeroShopPermission.ownerUserId, userId),
      eq(gmHero.ownerId, userId), sql`EXISTS (SELECT 1 FROM ${gmMember} AS target_member WHERE target_member.campaign_id = ${gmHero.campaignId} AND target_member.user_id = ${gmHero.ownerId} AND target_member.status = 'active')`))
    .orderBy(desc(gmHeroShopPermission.createdAt))
    .catch(() => []);

  const gmPermittedGrimoireHeroRows = await db
    .select({
      permissionId: gmHeroGrimoirePermission.id,
      heroId: gmHero.id,
      heroName: gmHero.name,
      level: gmHero.level,
      build: gmHero.build,
      campaignId: gmCampaign.id,
      campaignTitle: gmCampaign.title,
      campaignStatus: gmCampaign.status,
      ownerId: gmHero.ownerId,
      allowRead: gmHeroGrimoirePermission.allowRead,
      allowWrite: gmHeroGrimoirePermission.allowWrite,
      expiresAt: gmHeroGrimoirePermission.expiresAt,
    })
    .from(gmHeroGrimoirePermission)
    .innerJoin(gmHero, eq(gmHero.id, gmHeroGrimoirePermission.heroId))
    .innerJoin(gmCampaign, eq(gmCampaign.id, gmHeroGrimoirePermission.campaignId))
    .innerJoin(
      gmMember,
      and(
        eq(gmMember.campaignId, gmHeroGrimoirePermission.campaignId),
        eq(gmMember.userId, userId),
        eq(gmMember.role, "gm"),
        eq(gmMember.status, "active"),
      ),
    )
    .where(
      and(
        isNull(gmHeroGrimoirePermission.revokedAt),
        gt(gmHeroGrimoirePermission.expiresAt, now),
        eq(gmHero.status, "active"),
        isNull(gmHero.archivedAt),
        eq(gmHero.ownerId, gmHeroGrimoirePermission.ownerUserId),
        eq(gmHeroGrimoirePermission.allowRead, true),
        sql`EXISTS (SELECT 1 FROM ${gmMember} AS target_member WHERE target_member.campaign_id = ${gmHero.campaignId} AND target_member.user_id = ${gmHero.ownerId} AND target_member.status = 'active')`,
      ),
    )
    .orderBy(desc(gmHeroGrimoirePermission.updatedAt))
    .catch(() => []);

  const ownerGrimoirePermissionRows = await db
    .select({
      id: gmHeroGrimoirePermission.id,
      campaignId: gmHeroGrimoirePermission.campaignId,
      campaignTitle: gmCampaign.title,
      heroId: gmHeroGrimoirePermission.heroId,
      heroName: gmHero.name,
      allowRead: gmHeroGrimoirePermission.allowRead,
      allowWrite: gmHeroGrimoirePermission.allowWrite,
      expiresAt: gmHeroGrimoirePermission.expiresAt,
      revokedAt: gmHeroGrimoirePermission.revokedAt,
      createdAt: gmHeroGrimoirePermission.createdAt,
    })
    .from(gmHeroGrimoirePermission)
    .innerJoin(gmHero, eq(gmHero.id, gmHeroGrimoirePermission.heroId))
    .innerJoin(gmCampaign, eq(gmCampaign.id, gmHeroGrimoirePermission.campaignId))
    .where(
      and(
        eq(gmHeroGrimoirePermission.ownerUserId, userId),
        eq(gmHero.ownerId, userId),
        sql`EXISTS (SELECT 1 FROM ${gmMember} AS target_member WHERE target_member.campaign_id = ${gmHero.campaignId} AND target_member.user_id = ${gmHero.ownerId} AND target_member.status = 'active')`,
      ),
    )
    .orderBy(desc(gmHeroGrimoirePermission.createdAt))
    .catch(() => []);

  const grantRows = await db
    .select({
      id: gmCopilotGrant.id,
      clientId: gmCopilotGrant.clientId,
      clientName: gmCopilotGrant.clientName,
      campaignId: gmCopilotGrant.campaignId,
      campaignTitle: gmCampaign.title,
      scopes: gmCopilotGrant.scopes,
      expiresAt: gmCopilotGrant.expiresAt,
      revokedAt: gmCopilotGrant.revokedAt,
      lastUsedAt: gmCopilotGrant.lastUsedAt,
      createdAt: gmCopilotGrant.createdAt,
    })
    .from(gmCopilotGrant)
    .innerJoin(gmCampaign, eq(gmCampaign.id, gmCopilotGrant.campaignId))
    .where(
      and(
        eq(gmCopilotGrant.userId, userId),
        eq(gmCopilotGrant.resource, resourceUrl),
      ),
    )
    .orderBy(desc(gmCopilotGrant.createdAt));

  const charGrantRows = await db
    .select({
      id: mcpCharacterGrant.id,
      clientId: mcpCharacterGrant.clientId,
      clientName: mcpCharacterGrant.clientName,
      characterId: mcpCharacterGrant.characterId,
      characterName: character.name,
      scopes: mcpCharacterGrant.scopes,
      expiresAt: mcpCharacterGrant.expiresAt,
      revokedAt: mcpCharacterGrant.revokedAt,
      lastUsedAt: mcpCharacterGrant.lastUsedAt,
      createdAt: mcpCharacterGrant.createdAt,
    })
    .from(mcpCharacterGrant)
    .innerJoin(character, eq(character.id, mcpCharacterGrant.characterId))
    .where(
      and(
        eq(mcpCharacterGrant.userId, userId),
        eq(mcpCharacterGrant.resource, resourceUrl),
      ),
    )
    .orderBy(desc(mcpCharacterGrant.createdAt))
    .catch(() => []);

  const heroGrantRows = await db
    .select({
      id: mcpCampaignHeroGrant.id,
      clientId: mcpCampaignHeroGrant.clientId,
      clientName: mcpCampaignHeroGrant.clientName,
      campaignId: mcpCampaignHeroGrant.campaignId,
      campaignTitle: gmCampaign.title,
      heroId: mcpCampaignHeroGrant.heroId,
      heroName: gmHero.name,
      accessMode: mcpCampaignHeroGrant.accessMode,
      scopes: mcpCampaignHeroGrant.scopes,
      expiresAt: mcpCampaignHeroGrant.expiresAt,
      revokedAt: mcpCampaignHeroGrant.revokedAt,
      lastUsedAt: mcpCampaignHeroGrant.lastUsedAt,
      createdAt: mcpCampaignHeroGrant.createdAt,
    })
    .from(mcpCampaignHeroGrant)
    .innerJoin(gmCampaign, eq(gmCampaign.id, mcpCampaignHeroGrant.campaignId))
    .innerJoin(gmHero, eq(gmHero.id, mcpCampaignHeroGrant.heroId))
    .where(
      and(
        eq(mcpCampaignHeroGrant.userId, userId),
        eq(mcpCampaignHeroGrant.resource, resourceUrl),
      ),
    )
    .orderBy(desc(mcpCampaignHeroGrant.createdAt))
    .catch(() => []);

  const pendingQuoteRows = await db
    .select({
      id: mcpShopCartQuote.id,
      clientName: mcpShopCartQuote.clientName,
      contextType: mcpShopCartQuote.contextType,
      characterId: mcpShopCartQuote.characterId,
      characterName: mcpShopCartQuote.characterName,
      campaignId: mcpShopCartQuote.campaignId,
      actorRole: mcpShopCartQuote.actorRole,
      status: mcpShopCartQuote.status,
      summaryJson: mcpShopCartQuote.summaryJson,
      expiresAt: mcpShopCartQuote.expiresAt,
      createdAt: mcpShopCartQuote.createdAt,
    })
    .from(mcpShopCartQuote)
    .where(
      and(
        eq(mcpShopCartQuote.userId, userId),
        inArray(mcpShopCartQuote.status, ["pending_approval", "approved"]),
        gt(mcpShopCartQuote.expiresAt, now),
      ),
    )
    .orderBy(desc(mcpShopCartQuote.createdAt))
    .limit(20)
    .catch(() => []);

  const pendingGrimoireQuoteRows = await db
    .select({
      id: mcpGrimoireQuote.id,
      clientName: mcpGrimoireQuote.clientName,
      contextType: mcpGrimoireQuote.contextType,
      characterId: mcpGrimoireQuote.characterId,
      characterName: mcpGrimoireQuote.characterName,
      campaignId: mcpGrimoireQuote.campaignId,
      actorRole: mcpGrimoireQuote.actorRole,
      status: mcpGrimoireQuote.status,
      requiresGmTimeApproval: mcpGrimoireQuote.requiresGmTimeApproval,
      sessionId: mcpGrimoireQuote.sessionId,
      approvedAt: mcpGrimoireQuote.approvedAt,
      gmTimeApprovedAt: mcpGrimoireQuote.gmTimeApprovedAt,
      summaryJson: mcpGrimoireQuote.summaryJson,
      expiresAt: mcpGrimoireQuote.expiresAt,
      createdAt: mcpGrimoireQuote.createdAt,
    })
    .from(mcpGrimoireQuote)
    .where(
      and(
        eq(mcpGrimoireQuote.userId, userId),
        inArray(mcpGrimoireQuote.status, ["pending_approval", "approved"]),
        gt(mcpGrimoireQuote.expiresAt, now),
      ),
    )
    .orderBy(desc(mcpGrimoireQuote.createdAt))
    .limit(20)
    .catch(() => []);

  const activeGmCampaignIds = gmCampaignRows
    .filter((c) => c.status === "active")
    .map((c) => c.id);
  const gmCampaignTitleById = new Map(gmCampaignRows.map((c) => [c.id, c.title]));

  const pendingGmTimeGrimoireQuoteRows =
    activeGmCampaignIds.length > 0
      ? await db
          .select({
            id: mcpGrimoireQuote.id,
            clientName: mcpGrimoireQuote.clientName,
            characterId: mcpGrimoireQuote.characterId,
            characterName: mcpGrimoireQuote.characterName,
            campaignId: mcpGrimoireQuote.campaignId,
            status: mcpGrimoireQuote.status,
            sessionId: mcpGrimoireQuote.sessionId,
            approvedAt: mcpGrimoireQuote.approvedAt,
            gmTimeApprovedAt: mcpGrimoireQuote.gmTimeApprovedAt,
            summaryJson: mcpGrimoireQuote.summaryJson,
            expiresAt: mcpGrimoireQuote.expiresAt,
            createdAt: mcpGrimoireQuote.createdAt,
          })
          .from(mcpGrimoireQuote)
          .innerJoin(
            gmHero,
            and(
              eq(gmHero.id, mcpGrimoireQuote.characterId),
              eq(gmHero.campaignId, mcpGrimoireQuote.campaignId),
              eq(gmHero.ownerId, mcpGrimoireQuote.targetOwnerUserId),
              eq(gmHero.status, "active"),
              isNull(gmHero.archivedAt),
            ),
          )
          .where(
            and(
              eq(mcpGrimoireQuote.contextType, "gm_hero"),
              eq(mcpGrimoireQuote.requiresGmTimeApproval, true),
              inArray(mcpGrimoireQuote.campaignId, activeGmCampaignIds),
              ne(mcpGrimoireQuote.userId, userId),
              inArray(mcpGrimoireQuote.status, ["pending_approval", "approved"]),
              gt(mcpGrimoireQuote.expiresAt, now),
              sql`EXISTS (SELECT 1 FROM ${gmMember} AS target_member
                WHERE target_member.campaign_id = ${mcpGrimoireQuote.campaignId}
                  AND target_member.user_id = ${mcpGrimoireQuote.targetOwnerUserId}
                  AND target_member.status = 'active')`,
            ),
          )
          .orderBy(desc(mcpGrimoireQuote.createdAt))
          .limit(20)
          .catch(() => [])
      : [];

  const consentRows = await db
    .select({
      clientId: oauthConsent.clientId,
      scopes: oauthConsent.scopes,
      clientName: oauthClient.name,
      clientUri: oauthClient.uri,
    })
    .from(oauthConsent)
    .innerJoin(oauthClient, eq(oauthClient.clientId, oauthConsent.clientId))
    .where(eq(oauthConsent.userId, userId));

  const connectionMap = new Map<string, CopilotConnectionSummary>();
  const ensureConn = (clientId: string, clientName: string) => {
    let conn = connectionMap.get(clientId);
    if (!conn) {
      conn = {
        clientId,
        clientName,
        clientUri: null,
        hasActiveOAuthConsent: false,
        oauthConsentScopes: [],
        grants: [],
        characterGrants: [],
        campaignHeroGrants: [],
      };
      connectionMap.set(clientId, conn);
    }
    return conn;
  };

  for (const consent of consentRows) {
    connectionMap.set(consent.clientId, {
      clientId: consent.clientId,
      clientName: consent.clientName || consent.clientId,
      clientUri: consent.clientUri ?? null,
      hasActiveOAuthConsent: true,
      oauthConsentScopes: consent.scopes ?? [],
      grants: [],
      characterGrants: [],
      campaignHeroGrants: [],
    });
  }

  // Metadados de uma autorização permitem revogá-la, mas não permitem ler nomes
  // atuais ou saldos de personagens/campanhas fora do vínculo vigente.
  const visibleCampaignIds = new Set(gmCampaignRows.map((c) => c.id));
  const visibleGlobalIds = new Set(globalCharRows.map((c) => c.id));
  const visibleHeroKeys = new Set(
    [...ownCampaignHeroRows, ...gmPermittedHeroRows, ...gmPermittedGrimoireHeroRows]
      .filter((h) => h.campaignStatus !== "archived")
      .map((h) => `${h.campaignId}:${h.heroId}`),
  );
  const visibleGrimoireHeroKeys = new Set(
    [...ownCampaignHeroRows, ...gmPermittedGrimoireHeroRows]
      .filter((h) => h.campaignStatus !== "archived")
      .map((h) => `${h.campaignId}:${h.heroId}`),
  );

  for (const g of grantRows) {
    const conn = ensureConn(g.clientId, g.clientName);
    const visible = visibleCampaignIds.has(g.campaignId);
    const active = visible && g.revokedAt === null && g.expiresAt.getTime() > now.getTime();
    conn.grants.push({
      id: g.id,
      clientId: g.clientId,
      clientName: g.clientName,
      campaignId: g.campaignId,
      campaignTitle: visible ? g.campaignTitle : "Campanha indisponível",
      scopes: g.scopes,
      expiresAt: g.expiresAt.toISOString(),
      revokedAt: g.revokedAt ? g.revokedAt.toISOString() : null,
      lastUsedAt: g.lastUsedAt ? g.lastUsedAt.toISOString() : null,
      createdAt: g.createdAt.toISOString(),
      active,
    });
  }

  for (const cg of charGrantRows) {
    const conn = ensureConn(cg.clientId, cg.clientName);
    const visible = visibleGlobalIds.has(cg.characterId);
    const active = visible && cg.revokedAt === null && cg.expiresAt.getTime() > now.getTime();
    conn.characterGrants.push({
      id: cg.id,
      clientId: cg.clientId,
      clientName: cg.clientName,
      characterId: cg.characterId,
      characterName: visible ? cg.characterName : "Personagem indisponível",
      scopes: cg.scopes,
      expiresAt: cg.expiresAt.toISOString(),
      revokedAt: cg.revokedAt ? cg.revokedAt.toISOString() : null,
      lastUsedAt: cg.lastUsedAt ? cg.lastUsedAt.toISOString() : null,
      createdAt: cg.createdAt.toISOString(),
      active,
    });
  }

  for (const hg of heroGrantRows) {
    const conn = ensureConn(hg.clientId, hg.clientName);
    const visible = visibleHeroKeys.has(`${hg.campaignId}:${hg.heroId}`);
    const active = visible && hg.revokedAt === null && hg.expiresAt.getTime() > now.getTime();
    conn.campaignHeroGrants.push({
      id: hg.id,
      clientId: hg.clientId,
      clientName: hg.clientName,
      campaignId: hg.campaignId,
      campaignTitle: visible ? hg.campaignTitle : "Campanha indisponível",
      heroId: hg.heroId,
      heroName: visible ? hg.heroName : "Herói indisponível",
      accessMode: hg.accessMode,
      scopes: hg.scopes,
      expiresAt: hg.expiresAt.toISOString(),
      revokedAt: hg.revokedAt ? hg.revokedAt.toISOString() : null,
      lastUsedAt: hg.lastUsedAt ? hg.lastUsedAt.toISOString() : null,
      createdAt: hg.createdAt.toISOString(),
      active,
    });
  }

  const campaignHeroChoicesMap = new Map<
    string,
    {
      campaignId: string;
      campaignTitle: string;
      campaignStatus: string;
      heroId: string;
      heroName: string;
      classSummary: string;
      level: number;
      goldCp: number;
      accessMode: McpCampaignHeroAccessMode;
      canGrantWrite: boolean;
      canGrantShopRead: boolean;
      canGrantShopWrite: boolean;
      canGrantGrimoireRead: boolean;
      canGrantGrimoireWrite: boolean;
      maxCartGp: number | null;
    }
  >();

  for (const h of ownCampaignHeroRows) {
    if (h.campaignStatus === "archived") continue;
    campaignHeroChoicesMap.set(`${h.campaignId}:${h.heroId}`, {
      campaignId: h.campaignId,
      campaignTitle: h.campaignTitle,
      campaignStatus: h.campaignStatus,
      heroId: h.heroId,
      heroName: h.heroName,
      classSummary: formatClassSummaryPt(h.build),
      level: h.level,
      goldCp: h.build.goldCp ?? 0,
      accessMode: "owner",
      canGrantWrite: h.campaignStatus === "active",
      canGrantShopRead: true,
      canGrantShopWrite: h.campaignStatus === "active",
      canGrantGrimoireRead: true,
      canGrantGrimoireWrite: h.campaignStatus === "active",
      maxCartGp: null,
    });
  }

  for (const h of gmPermittedHeroRows) {
    if (h.campaignStatus === "archived") continue;
    const key = `${h.campaignId}:${h.heroId}`;
    if (campaignHeroChoicesMap.has(key)) continue;
    campaignHeroChoicesMap.set(key, {
      campaignId: h.campaignId,
      campaignTitle: h.campaignTitle,
      campaignStatus: h.campaignStatus,
      heroId: h.heroId,
      heroName: h.heroName,
      classSummary: formatClassSummaryPt(h.build),
      level: h.level,
      goldCp: h.build.goldCp ?? 0,
      accessMode: "gm_authorized",
      canGrantWrite: Boolean(h.allowWrite && h.campaignStatus === "active"),
      canGrantShopRead: true,
      canGrantShopWrite: Boolean(h.allowWrite && h.campaignStatus === "active"),
      canGrantGrimoireRead: false,
      canGrantGrimoireWrite: false,
      maxCartGp: h.maxCartGp ?? null,
    });
  }

  for (const h of gmPermittedGrimoireHeroRows) {
    if (h.campaignStatus === "archived") continue;
    const key = `${h.campaignId}:${h.heroId}`;
    const existing = campaignHeroChoicesMap.get(key);
    if (existing) {
      if (existing.accessMode === "gm_authorized") {
        existing.canGrantGrimoireRead = true;
        existing.canGrantGrimoireWrite = Boolean(h.allowWrite && h.campaignStatus === "active");
      }
      continue;
    }
    campaignHeroChoicesMap.set(key, {
      campaignId: h.campaignId,
      campaignTitle: h.campaignTitle,
      campaignStatus: h.campaignStatus,
      heroId: h.heroId,
      heroName: h.heroName,
      classSummary: formatClassSummaryPt(h.build),
      level: h.level,
      goldCp: h.build.goldCp ?? 0,
      accessMode: "gm_authorized",
      canGrantWrite: Boolean(h.allowWrite && h.campaignStatus === "active"),
      canGrantShopRead: false,
      canGrantShopWrite: false,
      canGrantGrimoireRead: true,
      canGrantGrimoireWrite: Boolean(h.allowWrite && h.campaignStatus === "active"),
      maxCartGp: null,
    });
  }

  return {
    mcpEnabled,
    mcpAllowed,
    resourceUrl,
    connections: Array.from(connectionMap.values()),
    gmCampaigns: gmCampaignRows.map((c) => ({
      id: c.id,
      title: c.title,
      status: c.status,
      updatedAt: c.updatedAt.toISOString(),
    })),
    globalCharacters: globalCharRows.map((c) => ({
      id: c.id,
      name: c.name,
      level: c.level,
      classSummary: formatClassSummaryPt(c.build),
      goldCp: c.build.goldCp ?? 0,
      shopRevision: c.build.shopRevision ?? 0,
      updatedAt: c.updatedAt.toISOString(),
    })),
    campaignHeroes: Array.from(campaignHeroChoicesMap.values()),
    heroShopPermissions: ownerShopPermissionRows.map((p) => ({
      id: p.id,
      campaignId: p.campaignId,
      campaignTitle: p.campaignTitle,
      heroId: p.heroId,
      heroName: p.heroName,
      allowRead: p.allowRead,
      allowWrite: p.allowWrite,
      maxCartGp: p.maxCartGp ?? null,
      expiresAt: p.expiresAt.toISOString(),
      revokedAt: p.revokedAt ? p.revokedAt.toISOString() : null,
      active: p.revokedAt === null && p.expiresAt.getTime() > now.getTime(),
      createdAt: p.createdAt.toISOString(),
    })),
    heroGrimoirePermissions: ownerGrimoirePermissionRows.map((p) => ({
      id: p.id,
      campaignId: p.campaignId,
      campaignTitle: p.campaignTitle,
      heroId: p.heroId,
      heroName: p.heroName,
      allowRead: p.allowRead,
      allowWrite: p.allowWrite,
      expiresAt: p.expiresAt.toISOString(),
      revokedAt: p.revokedAt ? p.revokedAt.toISOString() : null,
      active: p.revokedAt === null && p.expiresAt.getTime() > now.getTime(),
      createdAt: p.createdAt.toISOString(),
    })),
    pendingShopQuotes: pendingQuoteRows.filter((q) => q.contextType === "global"
      ? visibleGlobalIds.has(q.characterId)
      : visibleHeroKeys.has(`${q.campaignId}:${q.characterId}`)).map((q) => ({
      quoteId: q.id,
      clientName: q.clientName,
      contextType: q.contextType,
      characterId: q.characterId,
      characterName: q.characterName,
      campaignId: q.campaignId,
      actorRole: q.actorRole,
      status: q.status,
      summary: q.summaryJson,
      approvalUrl: `/mesa/conexoes-ia/cesta/${q.id}`,
      expiresAt: q.expiresAt.toISOString(),
      createdAt: q.createdAt.toISOString(),
    })),
    pendingGrimoireQuotes: pendingGrimoireQuoteRows
      .filter((q) =>
        q.contextType === "global"
          ? visibleGlobalIds.has(q.characterId)
          : visibleGrimoireHeroKeys.has(`${q.campaignId}:${q.characterId}`),
      )
      .map((q) => ({
        quoteId: q.id,
        clientName: q.clientName,
        contextType: q.contextType,
        characterId: q.characterId,
        characterName: q.characterName,
        campaignId: q.campaignId,
        actorRole: q.actorRole,
        status: q.status,
        requiresGmTimeApproval: q.requiresGmTimeApproval,
        sessionId: q.sessionId,
        sheetApproved: Boolean(q.approvedAt),
        gmTimeApproved: !q.requiresGmTimeApproval || Boolean(q.gmTimeApprovedAt),
        summary: q.summaryJson,
        approvalUrl: `/mesa/conexoes-ia/grimorio/${q.id}`,
        expiresAt: q.expiresAt.toISOString(),
        createdAt: q.createdAt.toISOString(),
      })),
    pendingGmTimeGrimoireQuotes: pendingGmTimeGrimoireQuoteRows.map((q) => ({
      quoteId: q.id,
      clientName: q.clientName,
      characterId: q.characterId,
      characterName: q.characterName,
      campaignId: q.campaignId,
      campaignTitle: q.campaignId ? (gmCampaignTitleById.get(q.campaignId) ?? "Campanha") : "Campanha",
      status: q.status,
      sessionId: q.sessionId,
      sheetApproved: Boolean(q.approvedAt),
      gmTimeApproved: Boolean(q.gmTimeApprovedAt),
      summary: q.summaryJson,
      approvalUrl: `/mesa/conexoes-ia/grimorio/${q.id}`,
      expiresAt: q.expiresAt.toISOString(),
      createdAt: q.createdAt.toISOString(),
    })),
  };
}

/**
 * Cria ou atualiza grants explícitos por campanha após confirmação do usuário na UI web.
 * Nunca cria grants automaticamente; verifica papel GM ativo para cada campanha informada.
 */
export async function saveUserCampaignGrants(input: {
  userId: string;
  email?: string | null;
  clientId: string;
  campaignIds: string[];
  scopes: string[];
  ttlDays?: number;
  origin?: string | null;
  requireActiveConsentScopes?: boolean;
}): Promise<{ grants: Array<{ id: string; campaignId: string; scopes: GmCopilotScope[]; expiresAt: string }> }> {
  if (!isMcpEnabled()) {
    throw new GmCampaignError("Copiloto MCP está desligado neste ambiente.", 503);
  }
  if (!isMcpAllowedForUser(input.userId, input.email)) {
    throw new GmCampaignError("Copiloto MCP indisponível para esta conta.", 403);
  }

  const normalizedScopes = normalizeCampaignTableScopes(input.scopes);
  if (normalizedScopes.length === 0) {
    throw new GmCampaignError("Selecione ao menos um escopo válido de campanha.", 400);
  }
  const uniqueCampaignIds = Array.from(new Set(input.campaignIds)).sort();
  if (uniqueCampaignIds.length === 0) {
    throw new GmCampaignError("Selecione ao menos uma campanha para autorizar.", 400);
  }

  const ttlDays = Math.max(1, Math.min(90, Math.floor(input.ttlDays ?? 30)));
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlDays * 24 * 60 * 60 * 1000);
  const resource = getMcpResourceUrl();
  const correlationId = randomUUID();

  return db.transaction(async (tx) => {
    // Tier 1: serializa gestão de grants com consentimento/revogação/execução do mesmo cliente
    await lockMcpPrincipalClientTx(tx, input.userId, input.clientId);

    const [clientRow] = await tx
      .select({
        clientId: oauthClient.clientId,
        name: oauthClient.name,
        disabled: oauthClient.disabled,
      })
      .from(oauthClient)
      .where(eq(oauthClient.clientId, input.clientId));

    if (!clientRow || clientRow.disabled) {
      throw new GmCampaignError("Cliente OAuth não encontrado ou desabilitado.", 404);
    }

    if (input.requireActiveConsentScopes) {
      const [consentRow] = await tx
        .select({ scopes: oauthConsent.scopes })
        .from(oauthConsent)
        .where(
          and(
            eq(oauthConsent.userId, input.userId),
            eq(oauthConsent.clientId, input.clientId),
          ),
        )
        .for("share");
      if (!consentRow) {
        throw new GmCampaignError(
          "Esta conexão OAuth não está ativa. Conecte novamente pelo assistente.",
          409,
        );
      }
      const consentedSet = new Set(consentRow.scopes ?? []);
      const unconsented = normalizedScopes.filter((s) => !consentedSet.has(s));
      if (unconsented.length > 0) {
        throw new GmCampaignError(
          `Novo escopo (${unconsented.join(", ")}) exige novo consentimento OAuth pelo assistente.`,
          403,
        );
      }
    }

    const gmRows = await tx
      .select({ campaignId: gmMember.campaignId })
      .from(gmMember)
      .where(
        and(
          eq(gmMember.userId, input.userId),
          eq(gmMember.role, "gm"),
          eq(gmMember.status, "active"),
          inArray(gmMember.campaignId, uniqueCampaignIds),
        ),
      );

    if (gmRows.length !== uniqueCampaignIds.length) {
      throw new GmCampaignError(
        "Uma ou mais campanhas selecionadas não pertencem a você como Mestre ativo.",
        403,
      );
    }

    const clientName = clientRow.name?.trim() || clientRow.clientId;
    const saved: Array<{
      id: string;
      campaignId: string;
      scopes: GmCopilotScope[];
      expiresAt: string;
    }> = [];

    for (const campaignId of uniqueCampaignIds) {
      // Revoga grants ativos anteriores para a mesma tupla antes de emitir o novo grant explícito.
      await tx
        .update(gmCopilotGrant)
        .set({ revokedAt: now, updatedAt: now })
        .where(
          and(
            eq(gmCopilotGrant.userId, input.userId),
            eq(gmCopilotGrant.clientId, input.clientId),
            eq(gmCopilotGrant.campaignId, campaignId),
            eq(gmCopilotGrant.resource, resource),
            isNull(gmCopilotGrant.revokedAt),
          ),
        );

      const id = randomUUID();
      await tx.insert(gmCopilotGrant).values({
        id,
        userId: input.userId,
        clientId: input.clientId,
        clientName,
        campaignId,
        resource,
        scopes: normalizedScopes,
        expiresAt,
        revokedAt: null,
        lastUsedAt: null,
        createdAt: now,
        updatedAt: now,
      });

      await tx.insert(gmCopilotAuditLog).values({
        id: randomUUID(),
        correlationId,
        userId: input.userId,
        clientId: input.clientId,
        campaignId,
        action: "grant.authorized",
        origin: sanitizeOriginForAudit(input.origin),
        resourceId: id,
        outcome: "ok",
        errorCode: null,
      });

      saved.push({
        id,
        campaignId,
        scopes: normalizedScopes,
        expiresAt: expiresAt.toISOString(),
      });
    }

    return { grants: saved };
  });
}

/**
 * Sincroniza grants ativos e cotações abertas quando o usuário altera/estreita escopos
 * no fluxo de consentimento OAuth (`POST /api/mesa/conexoes-ia/consent`).
 *
 * Garantias:
 * - Sob Tier 1 (`lockMcpPrincipalClientTx`), nenhum grant antigo mantém escopo desmarcado;
 * - Se um `oauth_consent` anterior existir e o usuário removeu algum escopo, o consentimento
 *   no banco é estreitado imediatamente (monotônico para baixo) sem ampliar nada antes do OAuth2;
 * - Cotações de loja abertas cujo escopo de escrita foi removido são imediatamente rejeitadas.
 */
export async function syncUserConsentScopesAndGrants(input: {
  userId: string;
  clientId: string;
  acceptedCopilotScopes: readonly GmCopilotScope[];
  finalOAuthScopes: readonly string[];
  origin?: string | null;
}): Promise<void> {
  const now = new Date();
  const resource = getMcpResourceUrl();
  const correlationId = randomUUID();
  const acceptedSet = new Set<GmCopilotScope>(normalizeGmCopilotScopes(input.acceptedCopilotScopes));
  const finalOAuthSet = new Set(input.finalOAuthScopes);

  await db.transaction(async (tx) => {
    // Tier 1
    await lockMcpPrincipalClientTx(tx, input.userId, input.clientId);

    // Tier 3: estreita oauth_consent existente imediatamente caso algum escopo tenha sido removido
    const [consentRow] = await tx
      .select({ id: oauthConsent.id, scopes: oauthConsent.scopes })
      .from(oauthConsent)
      .where(
        and(
          eq(oauthConsent.userId, input.userId),
          eq(oauthConsent.clientId, input.clientId),
        ),
      )
      .for("update");
    if (consentRow) {
      const currentScopes = consentRow.scopes ?? [];
      const narrowedConsent = currentScopes.filter((s) => finalOAuthSet.has(s));
      if (narrowedConsent.length !== currentScopes.length) {
        await tx
          .update(oauthConsent)
          .set({ scopes: narrowedConsent, updatedAt: now })
          .where(eq(oauthConsent.id, consentRow.id));
      }
    }

    // Tier 4: sincroniza todos os grants ativos (campanha, personagem global, herói de campanha)
    const activeCampGrants = await tx
      .select({ id: gmCopilotGrant.id, scopes: gmCopilotGrant.scopes })
      .from(gmCopilotGrant)
      .where(
        and(
          eq(gmCopilotGrant.userId, input.userId),
          eq(gmCopilotGrant.clientId, input.clientId),
          eq(gmCopilotGrant.resource, resource),
          isNull(gmCopilotGrant.revokedAt),
        ),
      )
      .orderBy(gmCopilotGrant.id)
      .for("update");
    for (const g of activeCampGrants) {
      const narrowed = normalizeCampaignTableScopes(
        g.scopes.filter((s) => acceptedSet.has(s)),
      );
      if (narrowed.length === 0) {
        await tx
          .update(gmCopilotGrant)
          .set({ revokedAt: now, updatedAt: now })
          .where(eq(gmCopilotGrant.id, g.id));
      } else if (narrowed.length !== g.scopes.length) {
        await tx
          .update(gmCopilotGrant)
          .set({ scopes: narrowed, updatedAt: now })
          .where(eq(gmCopilotGrant.id, g.id));
      }
    }

    const activeCharGrants = await tx
      .select({ id: mcpCharacterGrant.id, scopes: mcpCharacterGrant.scopes })
      .from(mcpCharacterGrant)
      .where(
        and(
          eq(mcpCharacterGrant.userId, input.userId),
          eq(mcpCharacterGrant.clientId, input.clientId),
          eq(mcpCharacterGrant.resource, resource),
          isNull(mcpCharacterGrant.revokedAt),
        ),
      )
      .orderBy(mcpCharacterGrant.id)
      .for("update");
    for (const g of activeCharGrants) {
      const narrowed = normalizeCharacterGlobalScopes(
        g.scopes.filter((s) => acceptedSet.has(s)),
      );
      if (narrowed.length === 0) {
        await tx
          .update(mcpCharacterGrant)
          .set({ revokedAt: now, updatedAt: now })
          .where(eq(mcpCharacterGrant.id, g.id));
      } else if (narrowed.length !== g.scopes.length) {
        await tx
          .update(mcpCharacterGrant)
          .set({ scopes: narrowed, updatedAt: now })
          .where(eq(mcpCharacterGrant.id, g.id));
      }
    }

    const activeHeroGrants = await tx
      .select({ id: mcpCampaignHeroGrant.id, scopes: mcpCampaignHeroGrant.scopes })
      .from(mcpCampaignHeroGrant)
      .where(
        and(
          eq(mcpCampaignHeroGrant.userId, input.userId),
          eq(mcpCampaignHeroGrant.clientId, input.clientId),
          eq(mcpCampaignHeroGrant.resource, resource),
          isNull(mcpCampaignHeroGrant.revokedAt),
        ),
      )
      .orderBy(mcpCampaignHeroGrant.id)
      .for("update");
    for (const g of activeHeroGrants) {
      const narrowed = normalizeCampaignHeroScopes(
        g.scopes.filter((s) => acceptedSet.has(s)),
      );
      if (narrowed.length === 0) {
        await tx
          .update(mcpCampaignHeroGrant)
          .set({ revokedAt: now, updatedAt: now })
          .where(eq(mcpCampaignHeroGrant.id, g.id));
      } else if (narrowed.length !== g.scopes.length) {
        await tx
          .update(mcpCampaignHeroGrant)
          .set({ scopes: narrowed, updatedAt: now })
          .where(eq(mcpCampaignHeroGrant.id, g.id));
      }
    }

    // Tier 6: cancela cotações abertas de contextos cujo escopo de escrita foi removido
    if (!acceptedSet.has("character:shop:write")) {
      await tx
        .update(mcpShopCartQuote)
        .set({ status: "rejected", rejectedAt: now, updatedAt: now })
        .where(
          and(
            eq(mcpShopCartQuote.userId, input.userId),
            eq(mcpShopCartQuote.clientId, input.clientId),
            eq(mcpShopCartQuote.contextType, "global"),
            inArray(mcpShopCartQuote.status, ["pending_approval", "approved"]),
          ),
        );
    }
    if (!acceptedSet.has("campaign:shop:write")) {
      await tx
        .update(mcpShopCartQuote)
        .set({ status: "rejected", rejectedAt: now, updatedAt: now })
        .where(
          and(
            eq(mcpShopCartQuote.userId, input.userId),
            eq(mcpShopCartQuote.clientId, input.clientId),
            eq(mcpShopCartQuote.contextType, "gm_hero"),
            inArray(mcpShopCartQuote.status, ["pending_approval", "approved"]),
          ),
        );
    }
    if (!acceptedSet.has("character:grimoire:write")) {
      await tx
        .update(mcpGrimoireQuote)
        .set({ status: "rejected", rejectedAt: now, updatedAt: now })
        .where(
          and(
            eq(mcpGrimoireQuote.userId, input.userId),
            eq(mcpGrimoireQuote.clientId, input.clientId),
            eq(mcpGrimoireQuote.contextType, "global"),
            inArray(mcpGrimoireQuote.status, ["pending_approval", "approved"]),
          ),
        );
    }
    if (!acceptedSet.has("campaign:grimoire:write")) {
      await tx
        .update(mcpGrimoireQuote)
        .set({ status: "rejected", rejectedAt: now, updatedAt: now })
        .where(
          and(
            eq(mcpGrimoireQuote.userId, input.userId),
            eq(mcpGrimoireQuote.clientId, input.clientId),
            eq(mcpGrimoireQuote.contextType, "gm_hero"),
            inArray(mcpGrimoireQuote.status, ["pending_approval", "approved"]),
          ),
        );
    }

    await tx.insert(gmCopilotAuditLog).values({
      id: randomUUID(),
      correlationId,
      userId: input.userId,
      clientId: input.clientId,
      campaignId: null,
      action: "consent.scopes_synced",
      origin: sanitizeOriginForAudit(input.origin),
      resourceId: input.clientId,
      outcome: "ok",
      errorCode: null,
    });
  });
}

/**
 * Revoga um único grant de campanha (efeito imediato mesmo para JWTs ainda não vencidos).
 */
export async function revokeSingleCopilotGrant(
  userId: string,
  grantId: string,
  origin?: string | null,
): Promise<{ ok: true; grantId: string; revokedAt: string }> {
  const now = new Date();
  const correlationId = randomUUID();

  return db.transaction(async (tx) => {
    const [peek] = await tx
      .select({ clientId: gmCopilotGrant.clientId })
      .from(gmCopilotGrant)
      .where(and(eq(gmCopilotGrant.id, grantId), eq(gmCopilotGrant.userId, userId)));
    if (!peek) {
      throw new GmCampaignError("Autorização não encontrada.", 404);
    }

    // Tier 1 antes de travar Tier 4
    await lockMcpPrincipalClientTx(tx, userId, peek.clientId);

    const [existing] = await tx
      .select()
      .from(gmCopilotGrant)
      .where(and(eq(gmCopilotGrant.id, grantId), eq(gmCopilotGrant.userId, userId)))
      .for("update");

    if (!existing) {
      throw new GmCampaignError("Autorização não encontrada.", 404);
    }

    if (!existing.revokedAt) {
      await tx
        .update(gmCopilotGrant)
        .set({ revokedAt: now, updatedAt: now })
        .where(eq(gmCopilotGrant.id, grantId));

      await tx.insert(gmCopilotAuditLog).values({
        id: randomUUID(),
        correlationId,
        userId,
        clientId: existing.clientId,
        campaignId: existing.campaignId,
        action: "grant.revoked",
        origin: sanitizeOriginForAudit(origin),
        resourceId: grantId,
        outcome: "ok",
        errorCode: null,
      });
    }

    return {
      ok: true as const,
      grantId,
      revokedAt: (existing.revokedAt ?? now).toISOString(),
    };
  });
}

/**
 * Revoga completamente uma conexão OAuth de cliente para o usuário:
 * Segue a ordem unificada de locks: Tier 1 -> Tier 3 (oauth_consent) -> Tier 4 (grants) -> Tier 6 (quotes).
 */
export async function revokeEntireCopilotClient(
  userId: string,
  clientId: string,
  origin?: string | null,
): Promise<{ ok: true; clientId: string; revokedAt: string }> {
  const now = new Date();
  const correlationId = randomUUID();

  return db.transaction(async (tx) => {
    // Tier 1
    await lockMcpPrincipalClientTx(tx, userId, clientId);

    // Tier 3: remove oauth_consent antes de grants/quotes
    await tx
      .delete(oauthConsent)
      .where(
        and(eq(oauthConsent.userId, userId), eq(oauthConsent.clientId, clientId)),
      );

    // Tier 4: revoga todos os grants ativos
    await tx
      .update(gmCopilotGrant)
      .set({ revokedAt: now, updatedAt: now })
      .where(
        and(
          eq(gmCopilotGrant.userId, userId),
          eq(gmCopilotGrant.clientId, clientId),
          isNull(gmCopilotGrant.revokedAt),
        ),
      );

    await tx
      .update(mcpCharacterGrant)
      .set({ revokedAt: now, updatedAt: now })
      .where(
        and(
          eq(mcpCharacterGrant.userId, userId),
          eq(mcpCharacterGrant.clientId, clientId),
          isNull(mcpCharacterGrant.revokedAt),
        ),
      )
      .catch(() => {});

    await tx
      .update(mcpCampaignHeroGrant)
      .set({ revokedAt: now, updatedAt: now })
      .where(
        and(
          eq(mcpCampaignHeroGrant.userId, userId),
          eq(mcpCampaignHeroGrant.clientId, clientId),
          isNull(mcpCampaignHeroGrant.revokedAt),
        ),
      )
      .catch(() => {});

    // Tier 6: rejeita todas as cotações abertas (loja e grimório)
    await tx
      .update(mcpShopCartQuote)
      .set({ status: "rejected", rejectedAt: now, updatedAt: now })
      .where(
        and(
          eq(mcpShopCartQuote.userId, userId),
          eq(mcpShopCartQuote.clientId, clientId),
          inArray(mcpShopCartQuote.status, ["pending_approval", "approved"]),
        ),
      )
      .catch(() => {});

    await tx
      .update(mcpGrimoireQuote)
      .set({ status: "rejected", rejectedAt: now, updatedAt: now })
      .where(
        and(
          eq(mcpGrimoireQuote.userId, userId),
          eq(mcpGrimoireQuote.clientId, clientId),
          inArray(mcpGrimoireQuote.status, ["pending_approval", "approved"]),
        ),
      )
      .catch(() => {});

    await tx
      .update(oauthAccessToken)
      .set({ revoked: now })
      .where(
        and(
          eq(oauthAccessToken.userId, userId),
          eq(oauthAccessToken.clientId, clientId),
          isNull(oauthAccessToken.revoked),
        ),
      );

    await tx
      .update(oauthRefreshToken)
      .set({ revoked: now })
      .where(
        and(
          eq(oauthRefreshToken.userId, userId),
          eq(oauthRefreshToken.clientId, clientId),
          isNull(oauthRefreshToken.revoked),
        ),
      );

    await tx
      .update(gmCopilotCombatDelegation)
      .set({
        status: "revoked",
        revokedAt: now,
        pauseReason: "Conexão OAuth revogada pelo Mestre.",
        updatedAt: now,
      })
      .where(
        and(
          eq(gmCopilotCombatDelegation.grantedByUserId, userId),
          eq(gmCopilotCombatDelegation.allowedClientId, clientId),
          inArray(gmCopilotCombatDelegation.status, ["active", "paused_for_gm"]),
        ),
      )
      .catch(() => {});

    await tx.insert(gmCopilotAuditLog).values({
      id: randomUUID(),
      correlationId,
      userId,
      clientId,
      campaignId: null,
      action: "connection.revoked",
      origin: sanitizeOriginForAudit(origin),
      resourceId: clientId,
      outcome: "ok",
      errorCode: null,
    });

    return { ok: true as const, clientId, revokedAt: now.toISOString() };
  });
}

export async function cleanupCopilotOperationalRows(): Promise<{
  expiredIdempotencyDeleted: number;
  oldAuditDeleted: number;
  expiredProposalsMarked: number;
  oldProposalsDeleted: number;
  expiredDraftsDeleted: number;
  expiredDelegationsMarked: number;
}> {
  const now = new Date();
  const auditCutoff = new Date(
    now.getTime() - MCP_AUDIT_RETENTION_DAYS * 24 * 60 * 60 * 1000,
  );
  const proposalRetentionCutoff = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

  const deletedIdemp = await db
    .delete(gmCopilotIdempotency)
    .where(lt(gmCopilotIdempotency.expiresAt, now))
    .returning({ id: gmCopilotIdempotency.id });

  const deletedAudit = await db
    .delete(gmCopilotAuditLog)
    .where(lt(gmCopilotAuditLog.createdAt, auditCutoff))
    .returning({ id: gmCopilotAuditLog.id });

  const markedProposals = await db
    .update(gmCopilotProposal)
    .set({ status: "expired", updatedAt: now })
    .where(
      and(
        eq(gmCopilotProposal.status, "pending"),
        lt(gmCopilotProposal.expiresAt, now),
      ),
    )
    .returning({ id: gmCopilotProposal.id })
    .catch(() => []);

  const deletedOldProposals = await db
    .delete(gmCopilotProposal)
    .where(lt(gmCopilotProposal.updatedAt, proposalRetentionCutoff))
    .returning({ id: gmCopilotProposal.id })
    .catch(() => []);

  const deletedDrafts = await db
    .delete(gmCopilotDraft)
    .where(lt(gmCopilotDraft.expiresAt, now))
    .returning({ id: gmCopilotDraft.id })
    .catch(() => []);

  const markedDelegations = await db
    .update(gmCopilotCombatDelegation)
    .set({ status: "expired", updatedAt: now })
    .where(
      and(
        inArray(gmCopilotCombatDelegation.status, ["active", "paused_for_gm"]),
        lt(gmCopilotCombatDelegation.expiresAt, now),
      ),
    )
    .returning({ id: gmCopilotCombatDelegation.id })
    .catch(() => []);

  await db
    .update(mcpShopCartQuote)
    .set({ status: "expired", updatedAt: now })
    .where(
      and(
        inArray(mcpShopCartQuote.status, ["pending_approval", "approved"]),
        lt(mcpShopCartQuote.expiresAt, now),
      ),
    )
    .catch(() => {});

  await db
    .delete(mcpShopIdempotency)
    .where(lt(mcpShopIdempotency.expiresAt, now))
    .catch(() => {});

  await db
    .update(mcpGrimoireQuote)
    .set({ status: "expired", updatedAt: now })
    .where(
      and(
        inArray(mcpGrimoireQuote.status, ["pending_approval", "approved"]),
        lt(mcpGrimoireQuote.expiresAt, now),
      ),
    )
    .catch(() => {});

  await db
    .delete(mcpGrimoireIdempotency)
    .where(lt(mcpGrimoireIdempotency.expiresAt, now))
    .catch(() => {});

  return {
    expiredIdempotencyDeleted: deletedIdemp.length,
    oldAuditDeleted: deletedAudit.length,
    expiredProposalsMarked: markedProposals.length,
    oldProposalsDeleted: deletedOldProposals.length,
    expiredDraftsDeleted: deletedDrafts.length,
    expiredDelegationsMarked: markedDelegations.length,
  };
}
