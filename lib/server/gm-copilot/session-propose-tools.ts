import { randomUUID } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { findCompendiumEntry } from "@/lib/data/compendium/query";
import { db } from "@/lib/db/client";
import {
  gmChapter,
  gmCopilotDraft,
  gmCopilotProposal,
  gmSession,
} from "@/lib/db/schema";
import { listMonsterCatalog } from "@/lib/game/gm-campaign/creatures";
import {
  classifyProposalMeta,
  dryRunProposalAgainstSnapshot,
  mcpProposalItemInputSchema,
  mcpSessionRecapDraftPayloadSchema,
  type McpProposalPayload,
} from "@/lib/game/gm-copilot/proposals";
import { GmCampaignError } from "@/lib/server/gm-campaign/errors";
import { readGmSessionSnapshot } from "@/lib/server/gm-campaign/store";
import { assertSafeNarrativeString } from "./character-build";
import { getCanonicalAppOrigin, isMcpLiveSessionEnabled } from "./config";
import {
  McpAuthzError,
  requireAuthorizedCampaignGrant,
  runAuthorizedIdempotentWriteTx,
  writeCopilotAuditLog,
  type VerifiedMcpPrincipal,
} from "./grants";
import {
  assertLiveSessionProposeEnabled,
  assertLiveSessionReadEnabled,
} from "./session-config";
import {
  PROPOSAL_TTL_MS,
  RECAP_DRAFT_TTL_MS,
  rowToProposalDto,
} from "./session-proposals";
import {
  McpDomainValidationError,
  UNTRUSTED_DATA_NOTICE,
  handleToolException,
  hashPayload,
  idempotencyKeySchema,
  type ToolOutcome,
} from "./tools";

function sessionTableUrl(campaignId: string, sessionId: string) {
  const tableUrl = `/mesa/${campaignId}/sessao/${sessionId}`;
  return {
    tableUrl,
    absoluteTableUrl: `${getCanonicalAppOrigin()}${tableUrl}`,
  };
}

function assertSafeTexts(checks: Array<[string, string | null | undefined]>): void {
  for (const [label, value] of checks) {
    if (!value) continue;
    const problem = assertSafeNarrativeString(value, label);
    if (problem) {
      throw new McpDomainValidationError("UNSAFE_TEXT", problem);
    }
  }
}

function assertSafeProposalPayloadStrings(payload: McpProposalPayload): void {
  switch (payload.type) {
    case "gm_read_aloud_card":
      assertSafeTexts([
        ["heading", payload.heading],
        ["text", payload.text],
      ]);
      break;
    case "gm_log_manual_effect":
      assertSafeTexts([
        ["title", payload.title],
        ["summary", payload.summary],
      ]);
      break;
    case "vision_upsert_light":
      assertSafeTexts([["source.label", payload.source.label]]);
      break;
    case "roll_check":
      if (payload.check.mode === "dice") {
        assertSafeTexts([["check.label", payload.check.label]]);
      } else {
        assertSafeTexts([["check.sourceLabel", payload.check.sourceLabel]]);
      }
      break;
    case "gm_spawn_unit":
      assertSafeTexts([
        ["label", payload.label],
        ["notes", payload.notes],
      ]);
      break;
    case "gm_intervene":
      assertSafeTexts([["intervention.reason", payload.intervention.reason]]);
      break;
    default:
      break;
  }
}

const VALID_MONSTER_TEMPLATE_IDS = new Set(listMonsterCatalog().map((m) => m.id));

// =========================================================================
// Schemas Zod estritos — Fatia 3B (Propostas Assistidas + Rascunho de Recap)
// =========================================================================

export const proposeSessionActionInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    sessionId: z.uuid("sessionId deve ser um UUID válido."),
    expectedRevision: z
      .number()
      .int()
      .min(1, "expectedRevision é obrigatório (consulte get_session_state antes de propor)."),
    idempotencyKey: idempotencyKeySchema,
    batchTitle: z.string().trim().min(2).max(120).optional(),
    items: z
      .array(mcpProposalItemInputSchema)
      .min(1, "Informe ao menos 1 proposta.")
      .max(5, "Um pacote de propostas aceita no máximo 5 ações correlacionadas."),
  })
  .strict();

export const listPendingSessionProposalsInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    sessionId: z.uuid("sessionId deve ser um UUID válido."),
    includeResolved: z.boolean().default(false),
  })
  .strict();

export const cancelSessionProposalInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    sessionId: z.uuid("sessionId deve ser um UUID válido."),
    proposalId: z.uuid("proposalId deve ser um UUID válido."),
    idempotencyKey: idempotencyKeySchema,
  })
  .strict();

export const createSessionRecapDraftInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    sessionId: z.uuid("sessionId deve ser um UUID válido."),
    idempotencyKey: idempotencyKeySchema,
    recap: mcpSessionRecapDraftPayloadSchema,
  })
  .strict();

// =========================================================================
// Implementações das ferramentas MCP — Fatia 3B
// =========================================================================

export async function runProposeSessionAction(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof proposeSessionActionInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    if (!isMcpLiveSessionEnabled()) {
      throw new McpAuthzError(
        "Propostas ao vivo estão desligadas neste ambiente (MCP_LIVE_SESSION_ENABLED).",
        "LIVE_SESSION_DISABLED",
        503,
      );
    }

    assertSafeTexts([["batchTitle", input.batchTitle]]);
    for (const item of input.items) {
      assertSafeTexts([["safetySummary", item.safetySummary]]);
      assertSafeProposalPayloadStrings(item.command);
    }

    const payloadHash = hashPayload({
      sessionId: input.sessionId,
      expectedRevision: input.expectedRevision,
      batchTitle: input.batchTitle ?? null,
      items: input.items,
    });

    // Pré-valida estado atual e dry-run antes de gravar na fila privada do Mestre
    await assertLiveSessionProposeEnabled(input.campaignId, input.sessionId);

    const writeResult = await runAuthorizedIdempotentWriteTx({
      principal,
      campaignId: input.campaignId,
      requiredScope: "session:propose",
      operation: "propose_session_action",
      auditAction: "mcp.write.propose_session_action",
      idempotencyKey: input.idempotencyKey,
      payloadHash,
      execute: async (tx, grant) => {
        // Revalida sessão e flag dentro da transação
        await assertLiveSessionProposeEnabled(grant.campaignId, input.sessionId);

        const snapshot = await readGmSessionSnapshot(
          principal.userId,
          grant.campaignId,
          input.sessionId,
        );
        if (snapshot.viewerRole !== "gm") {
          throw new GmCampaignError("Apenas o mestre pode receber propostas.", 403);
        }
        if (snapshot.phase === "closed") {
          throw new GmCampaignError("Sessão já encerrada.", 409, snapshot.revision);
        }
        if (snapshot.revision !== input.expectedRevision) {
          throw new GmCampaignError(
            `A sessão avançou para a revisão ${snapshot.revision}. Releia get_session_state antes de propor.`,
            409,
            snapshot.revision,
          );
        }

        const validCampaignCreatureIds = new Set(
          (snapshot.campaignCreatures ?? []).map((c) => c.id),
        );

        const prepared = input.items.map((item, idx) => {
          const dry = dryRunProposalAgainstSnapshot(item.command, snapshot, {
            validMonsterTemplateIds: VALID_MONSTER_TEMPLATE_IDS,
            validCampaignCreatureIds,
            validCompendiumEntryCheck: (id) => Boolean(findCompendiumEntry(id)),
          });
          if (dry.errors.length > 0) {
            throw new McpDomainValidationError(
              "PROPOSAL_DRY_RUN_FAILED",
              `Item ${idx + 1} rejeitado no dry-run: ${dry.errors.join(" ")}`,
              { itemIndex: idx, errors: dry.errors, warnings: dry.warnings },
            );
          }
          const meta = classifyProposalMeta(item.command);
          return {
            id: randomUUID(),
            item,
            meta,
            warnings: dry.warnings,
          };
        });

        const batchId =
          prepared.length > 1 || input.batchTitle ? randomUUID() : null;
        const batchTitle =
          input.batchTitle ?? (batchId ? `Pacote de cena (${prepared.length} ações)` : null);
        const now = new Date();
        const expiresAt = new Date(now.getTime() + PROPOSAL_TTL_MS);

        await tx.insert(gmCopilotProposal).values(
          prepared.map((p) => ({
            id: p.id,
            campaignId: grant.campaignId,
            sessionId: snapshot.sessionId,
            batchId,
            batchTitle,
            createdByUserId: principal.userId,
            clientId: principal.clientId,
            kind: p.meta.kind,
            title: p.meta.title,
            commandJson: p.item.command as unknown as Record<string, unknown>,
            safetySummary: p.item.safetySummary,
            previewJson: {
              commandType: p.item.command.type,
              publicEffect: p.meta.publicEffect,
              targetSummary: p.meta.targetSummary,
              warnings: p.warnings,
            },
            baseRevision: snapshot.revision,
            basePhase: snapshot.phase,
            invalidationPolicy: p.meta.invalidationPolicy,
            status: "pending" as const,
            expiresAt,
            createdAt: now,
            updatedAt: now,
          })),
        );

        const links = sessionTableUrl(grant.campaignId, snapshot.sessionId);
        return {
          resourceId: batchId ?? prepared[0]!.id,
          payload: {
            ok: true,
            executed: false,
            visibleToPlayers: false,
            requiresHumanApprovalInWebUi: true,
            campaignId: grant.campaignId,
            sessionId: snapshot.sessionId,
            baseRevision: snapshot.revision,
            basePhase: snapshot.phase,
            batchId,
            batchTitle,
            expiresAt: expiresAt.toISOString(),
            proposals: prepared.map((p) => ({
              proposalId: p.id,
              kind: p.meta.kind,
              title: p.meta.title,
              commandType: p.item.command.type,
              invalidationPolicy: p.meta.invalidationPolicy,
              publicEffect: p.meta.publicEffect,
              warnings: p.warnings,
              status: "pending",
            })),
            ...links,
          },
        };
      },
    });

    const p = writeResult.payload;
    const count = (p.proposals as unknown[]).length;
    return {
      text:
        `${count} proposta(s) enfileirada(s) no painel privado do Mestre${p.batchTitle ? ` (${String(p.batchTitle)})` : ""} ` +
        `aguardando aprovação em 1 clique${writeResult.replay ? " [replay idempotente]" : ""}. ` +
        `Nenhuma ação foi executada nem exibida aos jogadores.`,
      structuredContent: p,
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.write.propose_session_action",
      origin: principal.origin,
      resourceId: input.sessionId,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

export async function runListPendingSessionProposals(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof listPendingSessionProposalsInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    const grant = await requireAuthorizedCampaignGrant(
      principal,
      input.campaignId,
      "session:read",
      "read",
    );

    await assertLiveSessionReadEnabled(grant.campaignId, input.sessionId);

    const [sess] = await db
      .select({
        id: gmSession.id,
        revision: gmSession.revision,
        phase: gmSession.phase,
      })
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

    const rows = await db
      .select()
      .from(gmCopilotProposal)
      .where(
        and(
          eq(gmCopilotProposal.sessionId, sess.id),
          eq(gmCopilotProposal.campaignId, grant.campaignId),
        ),
      )
      .orderBy(asc(gmCopilotProposal.createdAt));

    const nowMs = Date.now();
    const allDtos = rows.map((r) => rowToProposalDto(r, sess.revision, sess.phase, nowMs));
    const pending = allDtos.filter((d) => d.status === "pending");
    const resolved = input.includeResolved
      ? allDtos.filter((d) => d.status !== "pending").slice(-15)
      : [];

    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: grant.campaignId,
      action: "mcp.read.list_pending_session_proposals",
      origin: principal.origin,
      resourceId: sess.id,
      outcome: "ok",
    });

    return {
      text: `${pending.length} proposta(s) pendente(s) na fila do Mestre para esta sessão (rev ${sess.revision}).`,
      structuredContent: {
        ok: true,
        untrustedDataNotice: UNTRUSTED_DATA_NOTICE,
        campaignId: grant.campaignId,
        sessionId: sess.id,
        sessionRevision: sess.revision,
        sessionPhase: sess.phase,
        pending,
        ...(input.includeResolved ? { resolved } : {}),
      },
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.read.list_pending_session_proposals",
      origin: principal.origin,
      resourceId: input.sessionId,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

export async function runCancelSessionProposal(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof cancelSessionProposalInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    if (!isMcpLiveSessionEnabled()) {
      throw new McpAuthzError(
        "Propostas ao vivo estão desligadas neste ambiente (MCP_LIVE_SESSION_ENABLED).",
        "LIVE_SESSION_DISABLED",
        503,
      );
    }

    const payloadHash = hashPayload({
      sessionId: input.sessionId,
      proposalId: input.proposalId,
    });

    const writeResult = await runAuthorizedIdempotentWriteTx({
      principal,
      campaignId: input.campaignId,
      requiredScope: "session:propose",
      operation: "cancel_session_proposal",
      auditAction: "mcp.write.cancel_session_proposal",
      idempotencyKey: input.idempotencyKey,
      payloadHash,
      execute: async (tx, grant) => {
        const [existing] = await tx
          .select()
          .from(gmCopilotProposal)
          .where(
            and(
              eq(gmCopilotProposal.id, input.proposalId),
              eq(gmCopilotProposal.sessionId, input.sessionId),
              eq(gmCopilotProposal.campaignId, grant.campaignId),
            ),
          )
          .for("update");
        if (!existing) {
          throw new GmCampaignError("Proposta não encontrada nesta sessão.", 404);
        }
        if (
          existing.createdByUserId !== principal.userId ||
          existing.clientId !== principal.clientId
        ) {
          throw new GmCampaignError(
            "Esta conexão MCP só pode cancelar propostas pendentes criadas por ela mesma.",
            403,
          );
        }
        if (existing.status !== "pending") {
          throw new GmCampaignError(
            `Proposta em estado "${existing.status}" não pode ser cancelada pelo Copiloto.`,
            409,
          );
        }

        const now = new Date();
        await tx
          .update(gmCopilotProposal)
          .set({ status: "superseded", resolvedAt: now, updatedAt: now })
          .where(eq(gmCopilotProposal.id, existing.id));

        return {
          resourceId: existing.id,
          payload: {
            ok: true,
            campaignId: grant.campaignId,
            sessionId: input.sessionId,
            proposalId: existing.id,
            status: "superseded",
          },
        };
      },
    });

    return {
      text: `Proposta pendente ${String(writeResult.payload.proposalId)} cancelada/substituída antes de ser aprovada.`,
      structuredContent: writeResult.payload,
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.write.cancel_session_proposal",
      origin: principal.origin,
      resourceId: input.proposalId,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

export async function runCreateSessionRecapDraft(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof createSessionRecapDraftInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    if (!isMcpLiveSessionEnabled()) {
      throw new McpAuthzError(
        "Rascunhos de sessão estão desligados neste ambiente (MCP_LIVE_SESSION_ENABLED).",
        "LIVE_SESSION_DISABLED",
        503,
      );
    }

    const r = input.recap;
    assertSafeTexts([
      ["recap.summaryPublic", r.summaryPublic],
      ["recap.gmNotes", r.gmNotes],
      ["recap.nextSessionHook", r.nextSessionHook],
      ["recap.updateWhereWeAre", r.updateWhereWeAre],
      ["recap.updateNextSessionNote", r.updateNextSessionNote],
    ]);
    for (let i = 0; i < r.decisions.length; i++) {
      assertSafeTexts([[`recap.decisions[${i}]`, r.decisions[i]]]);
    }
    for (let i = 0; i < r.worldChanges.length; i++) {
      assertSafeTexts([[`recap.worldChanges[${i}]`, r.worldChanges[i]]]);
    }

    const payloadHash = hashPayload({
      sessionId: input.sessionId,
      recap: input.recap,
    });

    const writeResult = await runAuthorizedIdempotentWriteTx({
      principal,
      campaignId: input.campaignId,
      requiredScope: "session:propose",
      operation: "create_session_recap_draft",
      auditAction: "mcp.write.create_session_recap_draft",
      idempotencyKey: input.idempotencyKey,
      payloadHash,
      execute: async (tx, grant) => {
        const [sess] = await tx
          .select({ id: gmSession.id, title: gmSession.title, phase: gmSession.phase })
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

        if (r.chapterId) {
          const [ch] = await tx
            .select({ id: gmChapter.id })
            .from(gmChapter)
            .where(
              and(
                eq(gmChapter.id, r.chapterId),
                eq(gmChapter.campaignId, grant.campaignId),
              ),
            );
          if (!ch) {
            throw new GmCampaignError("Capítulo informado não pertence a esta campanha.", 404);
          }
        }

        const id = randomUUID();
        const now = new Date();
        const expiresAt = new Date(now.getTime() + RECAP_DRAFT_TTL_MS);

        await tx.insert(gmCopilotDraft).values({
          id,
          campaignId: grant.campaignId,
          sessionId: sess.id,
          kind: "session_recap",
          createdByUserId: principal.userId,
          clientId: principal.clientId,
          payloadJson: r as unknown as Record<string, unknown>,
          status: "draft",
          expiresAt,
          createdAt: now,
          updatedAt: now,
        });

        const links = sessionTableUrl(grant.campaignId, sess.id);
        return {
          resourceId: id,
          payload: {
            ok: true,
            published: false,
            visibleToPlayers: false,
            draftId: id,
            campaignId: grant.campaignId,
            sessionId: sess.id,
            sessionTitle: sess.title,
            status: "draft",
            expiresAt: expiresAt.toISOString(),
            instructions:
              "O rascunho foi salvo em área privada (gm_copilot_draft) e permanece invisível aos jogadores. O Mestre pode carregá-lo no modal Pós-Sessão da mesa para revisar e publicar.",
            ...links,
          },
        };
      },
    });

    const p = writeResult.payload;
    return {
      text:
        `Rascunho privado de recap salvo para "${String(p.sessionTitle)}" (invisível aos jogadores até o Mestre revisar no modal Pós-Sessão)` +
        `${writeResult.replay ? " [replay idempotente]" : ""}. Abrir mesa: ${String(p.tableUrl)}`,
      structuredContent: p,
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.write.create_session_recap_draft",
      origin: principal.origin,
      resourceId: input.sessionId,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}
