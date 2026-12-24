import { randomUUID } from "node:crypto";
import { and, desc, eq, gt, isNull, ne, or, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  gmCopilotProposal,
  gmEvent,
  gmMember,
  gmSession,
  gmSessionCopilotConfig,
} from "@/lib/db/schema";
import type { GmSessionPhase } from "@/lib/game/gm-campaign/types";
import { GmCampaignError } from "@/lib/server/gm-campaign/errors";
import {
  isMcpLiveSessionAllowedForUser,
  isMcpLiveSessionEnabled,
} from "./config";
import { McpAuthzError, writeCopilotAuditLog } from "./grants";

export const DEFAULT_LIVE_SESSION_TTL_HOURS = 8;
export const MAX_LIVE_SESSION_TTL_HOURS = 24;

export interface SessionCopilotStatus {
  liveSessionFeatureEnabled: boolean;
  mcpAllowedForUser: boolean;
  sessionId: string;
  campaignId: string;
  phase: GmSessionPhase;
  readEnabled: boolean;
  proposeEnabled: boolean;
  pendingProposalsCount: number;
  enabledAt: string | null;
  expiresAt: string | null;
  capabilities: {
    read: boolean;
    propose: boolean;
    delegate: boolean;
  };
}

export interface LiveEnabledSessionSummary {
  sessionId: string;
  campaignId: string;
  title: string;
  phase: GmSessionPhase;
  revision: number;
  openedAt: string;
  updatedAt: string;
  copilotEnabledAt: string | null;
  copilotExpiresAt: string | null;
  proposeEnabled: boolean;
}

function isMissingRelationError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code =
    (err as { code?: unknown; cause?: { code?: unknown } }).code ??
    (err as { cause?: { code?: unknown } }).cause?.code;
  return code === "42P01";
}

function isRowCurrentlyActive(
  row: { readEnabled: boolean; expiresAt: Date | null } | undefined,
  phase: GmSessionPhase,
  nowMs: number,
): boolean {
  if (!row || !row.readEnabled) return false;
  if (phase === "closed") return false;
  if (row.expiresAt && row.expiresAt.getTime() <= nowMs) return false;
  return true;
}

/**
 * Lê o status do toggle de Copiloto ao vivo para a UI do Mestre.
 * Estritamente GM-only (jogadores recebem 403/404).
 */
export async function getSessionCopilotStatusForGm(
  userId: string,
  email: string | null | undefined,
  campaignId: string,
  sessionId: string,
): Promise<SessionCopilotStatus> {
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
    throw new GmCampaignError("Apenas o mestre gerencia o Copiloto da sessão.", 403);
  }

  const [sess] = await db
    .select({
      id: gmSession.id,
      campaignId: gmSession.campaignId,
      phase: gmSession.phase,
    })
    .from(gmSession)
    .where(and(eq(gmSession.id, sessionId), eq(gmSession.campaignId, campaignId)));
  if (!sess) throw new GmCampaignError("Sessão não encontrada.", 404);

  const liveSessionFeatureEnabled = isMcpLiveSessionEnabled();
  const mcpAllowedForUser = isMcpLiveSessionAllowedForUser(userId, email);

  let configRow: typeof gmSessionCopilotConfig.$inferSelect | undefined;
  try {
    const [row] = await db
      .select()
      .from(gmSessionCopilotConfig)
      .where(
        and(
          eq(gmSessionCopilotConfig.sessionId, sessionId),
          eq(gmSessionCopilotConfig.campaignId, campaignId),
        ),
      );
    configRow = row;
  } catch (err) {
    if (!isMissingRelationError(err)) throw err;
  }

  const nowMs = Date.now();
  const readActive =
    liveSessionFeatureEnabled &&
    mcpAllowedForUser &&
    isRowCurrentlyActive(configRow, sess.phase, nowMs);
  const proposeActive = readActive && Boolean(configRow?.proposeEnabled);

  let pendingProposalsCount = 0;
  if (liveSessionFeatureEnabled && mcpAllowedForUser && sess.phase !== "closed") {
    try {
      const [cnt] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(gmCopilotProposal)
        .where(
          and(
            eq(gmCopilotProposal.sessionId, sessionId),
            eq(gmCopilotProposal.campaignId, campaignId),
            eq(gmCopilotProposal.status, "pending"),
            gt(gmCopilotProposal.expiresAt, sql`now()`),
          ),
        );
      pendingProposalsCount = cnt?.count ?? 0;
    } catch (err) {
      if (!isMissingRelationError(err)) throw err;
    }
  }

  return {
    liveSessionFeatureEnabled,
    mcpAllowedForUser,
    sessionId: sess.id,
    campaignId: sess.campaignId,
    phase: sess.phase,
    readEnabled: readActive,
    proposeEnabled: proposeActive,
    pendingProposalsCount,
    enabledAt: readActive && configRow?.enabledAt ? configRow.enabledAt.toISOString() : null,
    expiresAt: readActive && configRow?.expiresAt ? configRow.expiresAt.toISOString() : null,
    capabilities: {
      read: readActive,
      propose: proposeActive,
      delegate: false,
    },
  };
}

/**
 * Liga ou desliga o acesso de leitura e/ou fila de propostas do Copiloto para uma sessão.
 * Chamável exclusivamente pela UI web autenticada do Mestre (cookie + CSRF via gmApi).
 */
export async function setSessionCopilotReadEnabledForGm(params: {
  userId: string;
  email: string | null | undefined;
  campaignId: string;
  sessionId: string;
  readEnabled?: boolean;
  proposeEnabled?: boolean;
  ttlHours?: number;
  origin?: string | null;
}): Promise<SessionCopilotStatus> {
  if (!isMcpLiveSessionEnabled()) {
    throw new GmCampaignError(
      "Copiloto ao vivo está desligado neste ambiente (MCP_LIVE_SESSION_ENABLED=false).",
      503,
    );
  }
  if (!isMcpLiveSessionAllowedForUser(params.userId, params.email)) {
    throw new GmCampaignError(
      "Sua conta ainda não está habilitada no piloto do Copiloto ao vivo.",
      403,
    );
  }

  const ttlHours = Math.max(
    1,
    Math.min(MAX_LIVE_SESSION_TTL_HOURS, Math.floor(params.ttlHours ?? DEFAULT_LIVE_SESSION_TTL_HOURS)),
  );

  let status: SessionCopilotStatus;
  try {
    status = await db.transaction(async (tx) => {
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
        throw new GmCampaignError("Apenas o mestre gerencia o Copiloto da sessão.", 403);
      }

      const [sess] = await tx
        .select({
          id: gmSession.id,
          campaignId: gmSession.campaignId,
          phase: gmSession.phase,
        })
        .from(gmSession)
        .where(
          and(
            eq(gmSession.id, params.sessionId),
            eq(gmSession.campaignId, params.campaignId),
          ),
        )
        .for("update");
      if (!sess) throw new GmCampaignError("Sessão não encontrada.", 404);

      const [existingCfg] = await tx
        .select()
        .from(gmSessionCopilotConfig)
        .where(eq(gmSessionCopilotConfig.sessionId, sess.id));

      // Se ativar proposeEnabled, garante readEnabled=true; se desligar readEnabled, desliga proposeEnabled.
      let nextRead =
        params.readEnabled !== undefined
          ? params.readEnabled
          : Boolean(existingCfg?.readEnabled);
      let nextPropose =
        params.proposeEnabled !== undefined
          ? params.proposeEnabled
          : Boolean(existingCfg?.proposeEnabled);
      if (params.proposeEnabled === true) {
        nextRead = true;
      }
      if (!nextRead) {
        nextPropose = false;
      }

      if ((nextRead || nextPropose) && sess.phase === "closed") {
        throw new GmCampaignError(
          "Não é possível ativar o Copiloto ao vivo em uma sessão já encerrada.",
          409,
        );
      }

      const now = new Date();
      const expiresAt = nextRead
        ? new Date(now.getTime() + ttlHours * 60 * 60 * 1000)
        : null;
      const enabledAt = nextRead ? (existingCfg?.enabledAt ?? now) : null;

      await tx
        .insert(gmSessionCopilotConfig)
        .values({
          sessionId: sess.id,
          campaignId: sess.campaignId,
          readEnabled: nextRead,
          proposeEnabled: nextPropose,
          enabledByUserId: params.userId,
          enabledAt,
          expiresAt,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: gmSessionCopilotConfig.sessionId,
          set: {
            readEnabled: nextRead,
            proposeEnabled: nextPropose,
            enabledByUserId: params.userId,
            enabledAt,
            expiresAt,
            updatedAt: now,
          },
        });

      const [seqRow] = await tx
        .select({ maxSeq: sql<number>`coalesce(max(${gmEvent.seq}), 0)::int` })
        .from(gmEvent)
        .where(eq(gmEvent.sessionId, sess.id));
      const modeDesc = !nextRead
        ? "[Mestre] Copiloto ao vivo desativado nesta sessão."
        : nextPropose
          ? `[Mestre] Copiloto ao vivo (Leitura + Fila de Propostas) ativado por ${ttlHours}h.`
          : `[Mestre] Copiloto ao vivo (somente leitura) ativado nesta sessão por ${ttlHours}h.`;
      await tx.insert(gmEvent).values({
        id: randomUUID(),
        campaignId: sess.campaignId,
        sessionId: sess.id,
        seq: (seqRow?.maxSeq ?? 0) + 1,
        visibility: "gm-secret",
        kind: "system",
        actorUserId: params.userId,
        summary: modeDesc,
        createdAt: now,
      });

      const [cnt] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(gmCopilotProposal)
        .where(
          and(
            eq(gmCopilotProposal.sessionId, sess.id),
            eq(gmCopilotProposal.status, "pending"),
            gt(gmCopilotProposal.expiresAt, sql`now()`),
          ),
        );

      return {
        liveSessionFeatureEnabled: true,
        mcpAllowedForUser: true,
        sessionId: sess.id,
        campaignId: sess.campaignId,
        phase: sess.phase,
        readEnabled: nextRead && sess.phase !== "closed",
        proposeEnabled: nextPropose && sess.phase !== "closed",
        pendingProposalsCount: cnt?.count ?? 0,
        enabledAt: enabledAt ? enabledAt.toISOString() : null,
        expiresAt: expiresAt ? expiresAt.toISOString() : null,
        capabilities: {
          read: nextRead && sess.phase !== "closed",
          propose: nextPropose && sess.phase !== "closed",
          delegate: false,
        },
      };
    });
  } catch (err) {
    if (isMissingRelationError(err)) {
      throw new GmCampaignError(
        "Tabela de configuração de copiloto pendente de migração (execute npm run db:migrate).",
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
    action: status.proposeEnabled
      ? "web.session.copilot_propose_enable"
      : status.readEnabled
        ? "web.session.copilot_read_enable"
        : "web.session.copilot_disable",
    origin: params.origin ?? null,
    resourceId: params.sessionId,
    outcome: "ok",
  });

  return status;
}

/**
 * Lista sessões abertas/pausadas da campanha autorizada em que o toggle de leitura
 * do Copiloto está explicitamente ligado e não expirado.
 */
export async function listLiveEnabledSessionsForCampaign(
  campaignId: string,
): Promise<LiveEnabledSessionSummary[]> {
  if (!isMcpLiveSessionEnabled()) {
    throw new McpAuthzError(
      "Consulta ao vivo de sessões está desligada neste ambiente (MCP_LIVE_SESSION_ENABLED).",
      "LIVE_SESSION_DISABLED",
      503,
    );
  }

  let rows: Array<{
    sessionId: string;
    campaignId: string;
    title: string;
    phase: GmSessionPhase;
    revision: number;
    openedAt: Date;
    updatedAt: Date;
    enabledAt: Date | null;
    expiresAt: Date | null;
    proposeEnabled: boolean;
  }>;

  try {
    rows = await db
      .select({
        sessionId: gmSession.id,
        campaignId: gmSession.campaignId,
        title: gmSession.title,
        phase: gmSession.phase,
        revision: gmSession.revision,
        openedAt: gmSession.openedAt,
        updatedAt: gmSession.updatedAt,
        enabledAt: gmSessionCopilotConfig.enabledAt,
        expiresAt: gmSessionCopilotConfig.expiresAt,
        proposeEnabled: gmSessionCopilotConfig.proposeEnabled,
      })
      .from(gmSession)
      .innerJoin(
        gmSessionCopilotConfig,
        and(
          eq(gmSessionCopilotConfig.sessionId, gmSession.id),
          eq(gmSessionCopilotConfig.campaignId, gmSession.campaignId),
        ),
      )
      .where(
        and(
          eq(gmSession.campaignId, campaignId),
          ne(gmSession.phase, "closed"),
          eq(gmSessionCopilotConfig.readEnabled, true),
          or(
            isNull(gmSessionCopilotConfig.expiresAt),
            gt(gmSessionCopilotConfig.expiresAt, sql`now()`),
          ),
        ),
      )
      .orderBy(desc(gmSession.updatedAt));
  } catch (err) {
    if (isMissingRelationError(err)) {
      throw new McpAuthzError(
        "Consulta ao vivo de sessões pendente de migração.",
        "LIVE_SESSION_DISABLED",
        503,
      );
    }
    throw err;
  }

  return rows.map((r) => ({
    sessionId: r.sessionId,
    campaignId: r.campaignId,
    title: r.title,
    phase: r.phase,
    revision: r.revision,
    openedAt: r.openedAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    copilotEnabledAt: r.enabledAt ? r.enabledAt.toISOString() : null,
    copilotExpiresAt: r.expiresAt ? r.expiresAt.toISOString() : null,
    proposeEnabled: Boolean(r.proposeEnabled),
  }));
}

/**
 * Valida que a sessão pertence à campanha, não está encerrada e possui o toggle
 * "Copiloto ao vivo (Leitura)" explicitamente ativo e não expirado.
 */
export async function assertLiveSessionReadEnabled(
  campaignId: string,
  sessionId: string,
): Promise<{
  sessionId: string;
  phase: GmSessionPhase;
  proposeEnabled: boolean;
  enabledAt: string | null;
  expiresAt: string | null;
}> {
  if (!isMcpLiveSessionEnabled()) {
    throw new McpAuthzError(
      "Consulta ao vivo de sessões está desligada neste ambiente (MCP_LIVE_SESSION_ENABLED).",
      "LIVE_SESSION_DISABLED",
      503,
    );
  }

  let joined:
    | {
        sessionId: string;
        phase: GmSessionPhase;
        readEnabled: boolean | null;
        proposeEnabled: boolean | null;
        enabledAt: Date | null;
        expiresAt: Date | null;
      }
    | undefined;

  try {
    const [row] = await db
      .select({
        sessionId: gmSession.id,
        phase: gmSession.phase,
        readEnabled: gmSessionCopilotConfig.readEnabled,
        proposeEnabled: gmSessionCopilotConfig.proposeEnabled,
        enabledAt: gmSessionCopilotConfig.enabledAt,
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
      .where(and(eq(gmSession.id, sessionId), eq(gmSession.campaignId, campaignId)));
    joined = row;
  } catch (err) {
    if (isMissingRelationError(err)) {
      throw new McpAuthzError(
        "Consulta ao vivo de sessões pendente de migração.",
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
  const nowMs = Date.now();
  const active =
    Boolean(joined.readEnabled) &&
    (!joined.expiresAt || joined.expiresAt.getTime() > nowMs);
  if (!active) {
    throw new McpAuthzError(
      "O Copiloto ao vivo está desligado para esta sessão. O Mestre precisa ativar o toggle 'Copiloto ao vivo' no painel da sessão no DVinte.",
      "SESSION_COPILOT_DISABLED",
      403,
    );
  }

  return {
    sessionId: joined.sessionId,
    phase: joined.phase,
    proposeEnabled: Boolean(joined.proposeEnabled),
    enabledAt: joined.enabledAt ? joined.enabledAt.toISOString() : null,
    expiresAt: joined.expiresAt ? joined.expiresAt.toISOString() : null,
  };
}

/**
 * Valida que a fila de propostas ao vivo (Fatia 3B) está explicitamente ativada nesta sessão.
 */
export async function assertLiveSessionProposeEnabled(
  campaignId: string,
  sessionId: string,
) {
  const cfg = await assertLiveSessionReadEnabled(campaignId, sessionId);
  if (!cfg.proposeEnabled) {
    throw new McpAuthzError(
      "A fila de propostas do Copiloto está desligada para esta sessão. O Mestre precisa ativar 'Permitir propostas' no painel da sessão.",
      "SESSION_COPILOT_DISABLED",
      403,
    );
  }
  return cfg;
}
