import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  gmCopilotDraft,
  gmCopilotProposal,
  gmMember,
  gmSession,
} from "@/lib/db/schema";
import {
  evaluateProposalStaleness,
  isEngineSessionCommand,
  mcpProposalPayloadSchema,
  type McpProposalPayload,
  type McpSessionRecapDraftPayload,
  type ProposalPreviewMeta,
  type SessionProposalDto,
} from "@/lib/game/gm-copilot/proposals";
import { GmCampaignError } from "@/lib/server/gm-campaign/errors";
import { executeGmSessionCommand } from "@/lib/server/gm-campaign/store";
import { writeCopilotAuditLog } from "./grants";

export const PROPOSAL_TTL_MS = 20 * 60 * 1000; // 20 minutos
export const RECAP_DRAFT_TTL_MS = 14 * 24 * 60 * 60 * 1000; // 14 dias

function isMissingRelationError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code =
    (err as { code?: unknown; cause?: { code?: unknown } }).code ??
    (err as { cause?: { code?: unknown } }).cause?.code;
  return code === "42P01";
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
      "Apenas o mestre pode visualizar ou aprovar propostas do Copiloto.",
      403,
    );
  }
  const [sess] = await db
    .select({
      id: gmSession.id,
      campaignId: gmSession.campaignId,
      phase: gmSession.phase,
      revision: gmSession.revision,
    })
    .from(gmSession)
    .where(and(eq(gmSession.id, sessionId), eq(gmSession.campaignId, campaignId)));
  if (!sess) throw new GmCampaignError("Sessão não encontrada.", 404);
  return sess;
}

export function rowToProposalDto(
  row: typeof gmCopilotProposal.$inferSelect,
  currentRevision: number,
  currentPhase: typeof gmSession.$inferSelect["phase"],
  nowMs = Date.now(),
): SessionProposalDto {
  const parsedCommand = mcpProposalPayloadSchema.parse(row.commandJson);
  const { staleness, staleReason } = evaluateProposalStaleness({
    status: row.status,
    baseRevision: row.baseRevision,
    basePhase: row.basePhase,
    invalidationPolicy: row.invalidationPolicy,
    expiresAt: row.expiresAt,
    currentRevision,
    currentPhase,
    nowMs,
  });
  const preview = row.previewJson as unknown as ProposalPreviewMeta;
  return {
    id: row.id,
    campaignId: row.campaignId,
    sessionId: row.sessionId,
    batchId: row.batchId,
    batchTitle: row.batchTitle,
    kind: row.kind,
    title: row.title,
    command: parsedCommand,
    safetySummary: row.safetySummary,
    preview,
    baseRevision: row.baseRevision,
    basePhase: row.basePhase,
    invalidationPolicy: row.invalidationPolicy,
    status:
      row.status === "pending" && staleness === "expired" ? "expired" : row.status,
    staleness,
    staleReason,
    expiresAt: row.expiresAt.toISOString(),
    resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

export async function listSessionProposalsForGm(
  userId: string,
  campaignId: string,
  sessionId: string,
  options?: { includeResolved?: boolean },
): Promise<{
  sessionRevision: number;
  sessionPhase: typeof gmSession.$inferSelect["phase"];
  pending: SessionProposalDto[];
  recentResolved: SessionProposalDto[];
}> {
  const sess = await requireActiveGmOnSession(userId, campaignId, sessionId);
  const nowMs = Date.now();

  let rows: Array<typeof gmCopilotProposal.$inferSelect> = [];
  try {
    rows = await db
      .select()
      .from(gmCopilotProposal)
      .where(
        and(
          eq(gmCopilotProposal.sessionId, sessionId),
          eq(gmCopilotProposal.campaignId, campaignId),
        ),
      )
      .orderBy(asc(gmCopilotProposal.createdAt));
  } catch (err) {
    if (!isMissingRelationError(err)) throw err;
  }

  const dtos = rows.map((r) => rowToProposalDto(r, sess.revision, sess.phase, nowMs));
  const pending = dtos.filter((d) => d.status === "pending");
  const recentResolved = options?.includeResolved
    ? dtos.filter((d) => d.status !== "pending").slice(-15).reverse()
    : [];

  return {
    sessionRevision: sess.revision,
    sessionPhase: sess.phase,
    pending,
    recentResolved,
  };
}

export async function resolveSingleProposalAsGm(params: {
  userId: string;
  campaignId: string;
  sessionId: string;
  proposalId: string;
  action: "approve" | "reject";
  confirmStale?: boolean;
  origin?: string | null;
}): Promise<{
  proposal: SessionProposalDto;
  alreadyResolved?: boolean;
  executionResult?: Record<string, unknown>;
}> {
  const sess = await requireActiveGmOnSession(
    params.userId,
    params.campaignId,
    params.sessionId,
  );

  const [row] = await db
    .select()
    .from(gmCopilotProposal)
    .where(
      and(
        eq(gmCopilotProposal.id, params.proposalId),
        eq(gmCopilotProposal.sessionId, params.sessionId),
        eq(gmCopilotProposal.campaignId, params.campaignId),
      ),
    );
  if (!row) {
    throw new GmCampaignError("Proposta do Copiloto não encontrada nesta sessão.", 404);
  }

  const now = new Date();
  const nowMs = now.getTime();

  // Rejeição simples
  if (params.action === "reject") {
    if (row.status === "rejected") {
      return {
        proposal: rowToProposalDto(row, sess.revision, sess.phase, nowMs),
        alreadyResolved: true,
      };
    }
    if (row.status !== "pending") {
      throw new GmCampaignError(
        `Esta proposta já está em estado "${row.status}" e não pode ser descartada.`,
        409,
        sess.revision,
      );
    }
    const [updated] = await db
      .update(gmCopilotProposal)
      .set({
        status: "rejected",
        resolvedAt: now,
        resolvedByUserId: params.userId,
        updatedAt: now,
      })
      .where(
        and(
          eq(gmCopilotProposal.id, row.id),
          eq(gmCopilotProposal.status, "pending"),
        ),
      )
      .returning();

    await writeCopilotAuditLog({
      correlationId: randomUUID(),
      userId: params.userId,
      clientId: "dvinte-web-ui",
      campaignId: params.campaignId,
      action: "web.proposal.reject",
      origin: params.origin ?? null,
      resourceId: row.id,
      outcome: "ok",
    });

    return {
      proposal: rowToProposalDto(updated ?? row, sess.revision, sess.phase, nowMs),
    };
  }

  // Aprovação idempotente: se já aprovada, devolve recibo sem reexecutar
  if (row.status === "approved") {
    return {
      proposal: rowToProposalDto(row, sess.revision, sess.phase, nowMs),
      alreadyResolved: true,
      ...(row.executionResultJson ? { executionResult: row.executionResultJson } : {}),
    };
  }
  if (row.status !== "pending") {
    throw new GmCampaignError(
      `Esta proposta já está em estado "${row.status}" e não pode ser aprovada.`,
      409,
      sess.revision,
    );
  }

  const stalenessInfo = evaluateProposalStaleness({
    status: row.status,
    baseRevision: row.baseRevision,
    basePhase: row.basePhase,
    invalidationPolicy: row.invalidationPolicy,
    expiresAt: row.expiresAt,
    currentRevision: sess.revision,
    currentPhase: sess.phase,
    nowMs,
  });

  if (stalenessInfo.staleness === "expired") {
    await db
      .update(gmCopilotProposal)
      .set({ status: "expired", updatedAt: now })
      .where(eq(gmCopilotProposal.id, row.id));
    throw new GmCampaignError(
      "Esta proposta expirou. Peça ao Copiloto para gerar uma nova se ainda precisar.",
      409,
      sess.revision,
    );
  }

  if (stalenessInfo.staleness === "stale_blocked") {
    throw new GmCampaignError(
      `STALE_PROPOSAL: ${stalenessInfo.staleReason ?? "A mesa mudou desde que esta proposta foi criada."}`,
      409,
      sess.revision,
    );
  }

  if (stalenessInfo.staleness === "soft_warn" && !params.confirmStale) {
    throw new GmCampaignError(
      `SOFT_WARN_CONFIRM_REQUIRED: ${stalenessInfo.staleReason ?? "Confirme que deseja aplicar na revisão atual."}`,
      409,
      sess.revision,
    );
  }

  const payload: McpProposalPayload = mcpProposalPayloadSchema.parse(row.commandJson);

  // Cartão narrativo privado: apenas marca como lido/aprovado sem tocar no motor de combate/cena
  if (!isEngineSessionCommand(payload)) {
    const [updated] = await db
      .update(gmCopilotProposal)
      .set({
        status: "approved",
        resolvedAt: now,
        resolvedByUserId: params.userId,
        executionResultJson: { acknowledged: true, kind: "read_aloud_card" },
        updatedAt: now,
      })
      .where(
        and(
          eq(gmCopilotProposal.id, row.id),
          eq(gmCopilotProposal.status, "pending"),
        ),
      )
      .returning();

    await writeCopilotAuditLog({
      correlationId: randomUUID(),
      userId: params.userId,
      clientId: "dvinte-web-ui",
      campaignId: params.campaignId,
      action: "web.proposal.approve.read_aloud_card",
      origin: params.origin ?? null,
      resourceId: row.id,
      outcome: "ok",
    });

    return {
      proposal: rowToProposalDto(updated ?? row, sess.revision, sess.phase, nowMs),
      executionResult: { acknowledged: true },
    };
  }

  // Executa comando real pelo motor determinístico com idempotencyKey derivada do proposalId
  const idempotencyKey = `copprop-${row.id.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80)}`;
  let execResult: Record<string, unknown>;
  try {
    execResult = (await executeGmSessionCommand(
      params.userId,
      params.campaignId,
      params.sessionId,
      {
        expectedRevision: sess.revision,
        idempotencyKey,
        command: payload,
      },
    )) as Record<string, unknown>;
  } catch (err) {
    await writeCopilotAuditLog({
      correlationId: randomUUID(),
      userId: params.userId,
      clientId: "dvinte-web-ui",
      campaignId: params.campaignId,
      action: `web.proposal.approve.${payload.type}`,
      origin: params.origin ?? null,
      resourceId: row.id,
      outcome: "error",
      errorCode: err instanceof GmCampaignError ? String(err.status) : "EXEC_FAILED",
    });
    throw err;
  }

  const [updated] = await db
    .update(gmCopilotProposal)
    .set({
      status: "approved",
      resolvedAt: new Date(),
      resolvedByUserId: params.userId,
      executionResultJson: execResult,
      updatedAt: new Date(),
    })
    .where(eq(gmCopilotProposal.id, row.id))
    .returning();

  await writeCopilotAuditLog({
    correlationId: randomUUID(),
    userId: params.userId,
    clientId: "dvinte-web-ui",
    campaignId: params.campaignId,
    action: `web.proposal.approve.${payload.type}`,
    origin: params.origin ?? null,
    resourceId: row.id,
    outcome: "ok",
  });

  const nextRevision =
    typeof execResult.revision === "number" ? execResult.revision : sess.revision + 1;

  return {
    proposal: rowToProposalDto(updated ?? row, nextRevision, sess.phase),
    executionResult: execResult,
  };
}

export async function resolveBatchProposalsAsGm(params: {
  userId: string;
  campaignId: string;
  sessionId: string;
  batchId: string;
  action: "approve" | "reject";
  excludeProposalIds?: readonly string[];
  confirmStale?: boolean;
  origin?: string | null;
}): Promise<{
  batchId: string;
  approvedCount: number;
  rejectedCount: number;
  results: Array<{
    proposalId: string;
    status: string;
    error?: string;
  }>;
}> {
  const sess = await requireActiveGmOnSession(
    params.userId,
    params.campaignId,
    params.sessionId,
  );

  const rows = await db
    .select()
    .from(gmCopilotProposal)
    .where(
      and(
        eq(gmCopilotProposal.sessionId, params.sessionId),
        eq(gmCopilotProposal.campaignId, params.campaignId),
        eq(gmCopilotProposal.batchId, params.batchId),
        eq(gmCopilotProposal.status, "pending"),
      ),
    )
    .orderBy(asc(gmCopilotProposal.createdAt));

  if (rows.length === 0) {
    throw new GmCampaignError(
      "Nenhuma proposta pendente encontrada para este pacote.",
      404,
      sess.revision,
    );
  }

  const excluded = new Set(params.excludeProposalIds ?? []);

  if (params.action === "reject") {
    const now = new Date();
    const ids = rows.map((r) => r.id);
    await db
      .update(gmCopilotProposal)
      .set({
        status: "rejected",
        resolvedAt: now,
        resolvedByUserId: params.userId,
        updatedAt: now,
      })
      .where(
        and(
          eq(gmCopilotProposal.sessionId, params.sessionId),
          inArray(gmCopilotProposal.id, ids),
          eq(gmCopilotProposal.status, "pending"),
        ),
      );
    return {
      batchId: params.batchId,
      approvedCount: 0,
      rejectedCount: ids.length,
      results: ids.map((id) => ({ proposalId: id, status: "rejected" })),
    };
  }

  // Pré-checa staleness contra a revisão inicial do pacote antes de executar o primeiro item
  const nowMs = Date.now();
  const toApprove = rows.filter((r) => !excluded.has(r.id));
  for (const row of toApprove) {
    const check = evaluateProposalStaleness({
      status: row.status,
      baseRevision: row.baseRevision,
      basePhase: row.basePhase,
      invalidationPolicy: row.invalidationPolicy,
      expiresAt: row.expiresAt,
      currentRevision: sess.revision,
      currentPhase: sess.phase,
      nowMs,
    });
    if (check.staleness === "expired") {
      throw new GmCampaignError("Uma ou mais propostas deste pacote expiraram.", 409, sess.revision);
    }
    if (check.staleness === "stale_blocked") {
      throw new GmCampaignError(
        `STALE_PROPOSAL: ${check.staleReason ?? "A mesa avançou; reavalie o pacote antes de aplicar."}`,
        409,
        sess.revision,
      );
    }
    if (check.staleness === "soft_warn" && !params.confirmStale) {
      throw new GmCampaignError(
        `SOFT_WARN_CONFIRM_REQUIRED: ${check.staleReason ?? "Confirme aplicação do pacote na revisão atual."}`,
        409,
        sess.revision,
      );
    }
  }

  // Rejeita itens explicitamente desmarcados no pacote
  let rejectedCount = 0;
  const results: Array<{ proposalId: string; status: string; error?: string }> = [];
  for (const row of rows) {
    if (excluded.has(row.id)) {
      await resolveSingleProposalAsGm({
        userId: params.userId,
        campaignId: params.campaignId,
        sessionId: params.sessionId,
        proposalId: row.id,
        action: "reject",
        origin: params.origin,
      });
      rejectedCount += 1;
      results.push({ proposalId: row.id, status: "rejected" });
    }
  }

  // Executa itens aprovados em ordem; cada comando do mesmo pacote incrementa a revisão esperada
  let approvedCount = 0;
  for (let i = 0; i < toApprove.length; i++) {
    const row = toApprove[i]!;
    // Itens subsequentes do mesmo pacote esperam a revisão recém-gerada pelos passos anteriores
    if (i > 0) {
      const [latestSess] = await db
        .select({ revision: gmSession.revision })
        .from(gmSession)
        .where(eq(gmSession.id, params.sessionId));
      if (latestSess) {
        await db
          .update(gmCopilotProposal)
          .set({ baseRevision: latestSess.revision })
          .where(eq(gmCopilotProposal.id, row.id));
      }
    }
    try {
      await resolveSingleProposalAsGm({
        userId: params.userId,
        campaignId: params.campaignId,
        sessionId: params.sessionId,
        proposalId: row.id,
        action: "approve",
        confirmStale: true,
        origin: params.origin,
      });
      approvedCount += 1;
      results.push({ proposalId: row.id, status: "approved" });
    } catch (err) {
      results.push({
        proposalId: row.id,
        status: "failed",
        error: err instanceof Error ? err.message : "Falha ao executar item do pacote.",
      });
      break;
    }
  }

  return {
    batchId: params.batchId,
    approvedCount,
    rejectedCount,
    results,
  };
}

// =========================================================================
// Rascunhos privados de recap pós-sessão (gm_copilot_draft — GM-only)
// =========================================================================

export interface SessionRecapDraftDto {
  id: string;
  campaignId: string;
  sessionId: string;
  status: "draft" | "loaded" | "dismissed";
  payload: McpSessionRecapDraftPayload;
  createdAt: string;
  expiresAt: string;
}

export async function listSessionRecapDraftsForGm(
  userId: string,
  campaignId: string,
  sessionId: string,
): Promise<SessionRecapDraftDto[]> {
  await requireActiveGmOnSession(userId, campaignId, sessionId);

  let rows: Array<typeof gmCopilotDraft.$inferSelect> = [];
  try {
    rows = await db
      .select()
      .from(gmCopilotDraft)
      .where(
        and(
          eq(gmCopilotDraft.sessionId, sessionId),
          eq(gmCopilotDraft.campaignId, campaignId),
          eq(gmCopilotDraft.kind, "session_recap"),
        ),
      )
      .orderBy(desc(gmCopilotDraft.createdAt));
  } catch (err) {
    if (!isMissingRelationError(err)) throw err;
  }

  const nowMs = Date.now();
  return rows
    .filter((r) => r.status !== "dismissed" && r.expiresAt.getTime() > nowMs)
    .slice(0, 5)
    .map((r) => ({
      id: r.id,
      campaignId: r.campaignId,
      sessionId: r.sessionId,
      status: r.status,
      payload: r.payloadJson as unknown as McpSessionRecapDraftPayload,
      createdAt: r.createdAt.toISOString(),
      expiresAt: r.expiresAt.toISOString(),
    }));
}

export async function updateSessionRecapDraftStatusAsGm(params: {
  userId: string;
  campaignId: string;
  sessionId: string;
  draftId: string;
  action: "mark_loaded" | "dismiss";
}): Promise<{ ok: true; draftId: string; status: "loaded" | "dismissed" }> {
  await requireActiveGmOnSession(params.userId, params.campaignId, params.sessionId);
  const nextStatus = params.action === "mark_loaded" ? "loaded" : "dismissed";
  const [updated] = await db
    .update(gmCopilotDraft)
    .set({ status: nextStatus, updatedAt: new Date() })
    .where(
      and(
        eq(gmCopilotDraft.id, params.draftId),
        eq(gmCopilotDraft.sessionId, params.sessionId),
        eq(gmCopilotDraft.campaignId, params.campaignId),
      ),
    )
    .returning({ id: gmCopilotDraft.id });
  if (!updated) {
    throw new GmCampaignError("Rascunho de recap não encontrado.", 404);
  }
  return { ok: true, draftId: updated.id, status: nextStatus };
}
