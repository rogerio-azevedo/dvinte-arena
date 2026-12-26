import { z } from "zod";
import { delegatedCombatActionSchema } from "@/lib/game/gm-copilot/delegation";
import type { CombatAction } from "@/lib/rules/types";
import { writeCopilotAuditLog, type VerifiedMcpPrincipal } from "./grants";
import {
  executeDelegatedCombatActionForMcp,
  getDelegatedTurnContextForMcp,
  resolvePendingRollForMcp,
} from "./session-delegation";
import {
  handleToolException,
  idempotencyKeySchema,
  type ToolOutcome,
} from "./tools";

// =========================================================================
// Schemas Zod estritos — Fatia 3C (Condução Delegada de Encontros)
// =========================================================================

export const getDelegatedTurnContextInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    sessionId: z.uuid("sessionId deve ser um UUID válido."),
    encounterRunId: z.uuid("encounterRunId deve ser um UUID válido."),
  })
  .strict();

export const executeDelegatedCombatActionInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    sessionId: z.uuid("sessionId deve ser um UUID válido."),
    encounterRunId: z.uuid("encounterRunId deve ser um UUID válido."),
    combatantId: z.string().trim().min(1).max(80),
    expectedRevision: z
      .number()
      .int()
      .min(1, "expectedRevision é obrigatório (consulte get_delegated_turn_context antes de agir)."),
    idempotencyKey: idempotencyKeySchema,
    actionKey: z.string().trim().min(4).max(120).optional(),
    action: delegatedCombatActionSchema.optional(),
    tacticalNotePrivate: z.string().trim().max(280).optional(),
  })
  .strict()
  .refine(
    (v) => Boolean(v.actionKey || v.action),
    "Informe actionKey (preferencial) ou action correspondente a uma entrada exata de legalActions.",
  );

export const resolvePendingRollInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    sessionId: z.uuid("sessionId deve ser um UUID válido."),
    encounterRunId: z.uuid("encounterRunId deve ser um UUID válido."),
    rollRequestId: z.string().trim().min(1).max(120),
    expectedRevision: z
      .number()
      .int()
      .min(1, "expectedRevision é obrigatório (consulte get_delegated_turn_context antes de agir)."),
    expectedRollVersion: z.number().int().min(1).optional(),
    idempotencyKey: idempotencyKeySchema,
  })
  .strict();

// =========================================================================
// Handlers MCP — Fatia 3C (escopo session:combat:delegate)
// =========================================================================

export async function runGetDelegatedTurnContext(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof getDelegatedTurnContextInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    const payload = await getDelegatedTurnContextForMcp(principal, input);

    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.read.get_delegated_turn_context",
      origin: principal.origin,
      resourceId: input.encounterRunId,
      outcome: "ok",
    });

    const waiting = Boolean(payload.waitingForDelegatedActor);
    const waitingRoll = Boolean(payload.waitingForDelegatedRoll);
    const activeName = String(payload.activeActorName ?? "indefinido");
    const legalCount = Array.isArray(payload.legalActions)
      ? payload.legalActions.length
      : 0;
    const pendingRollCount = Array.isArray(payload.pendingRolls)
      ? payload.pendingRolls.length
      : 0;

    return {
      text: waitingRoll
        ? `Rolagem(ns) interativa(s) pendente(s) para combatente delegado (${pendingRollCount} pedido(s), rev ${String(payload.revision)}). Use resolve_pending_roll.`
        : waiting
          ? `Turno delegado ativo: vez de ${activeName} (Rodada ${String(payload.round)}, rev ${String(payload.revision)}). ${legalCount} ação(ões) legal(is) disponível(is).`
          : String(payload.instructions ?? `Aguardando turno (vez atual: ${activeName}).`),
      structuredContent: payload,
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.read.get_delegated_turn_context",
      origin: principal.origin,
      resourceId: input.encounterRunId,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

export async function runExecuteDelegatedCombatAction(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof executeDelegatedCombatActionInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    const result = await executeDelegatedCombatActionForMcp(principal, {
      campaignId: input.campaignId,
      sessionId: input.sessionId,
      encounterRunId: input.encounterRunId,
      combatantId: input.combatantId,
      expectedRevision: input.expectedRevision,
      idempotencyKey: input.idempotencyKey,
      actionKey: input.actionKey,
      action: input.action as CombatAction | undefined,
      tacticalNotePrivate: input.tacticalNotePrivate,
    });

    const p = result.payload;
    const actionDesc = String(
      (p.actionExecuted as { description?: string } | undefined)?.description ??
        "ação executada",
    );
    const pauseNote =
      p.delegationStatus === "paused_for_gm"
        ? ` [Delegação pausada para o Mestre: ${String(p.pauseReason ?? "")}]`
        : p.delegationStatus === "completed"
          ? " [Encontro encerrado — delegação finalizada]"
          : "";

    return {
      text:
        `Motor DVinte executou "${actionDesc}" para ${String(p.combatantName)} ` +
        `(rev ${String(p.newRevision)}${result.replay ? ", replay idempotente" : ""}).${pauseNote}`,
      structuredContent: p,
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.write.execute_delegated_combat_action",
      origin: principal.origin,
      resourceId: input.encounterRunId,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

export async function runResolvePendingRoll(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof resolvePendingRollInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    const result = await resolvePendingRollForMcp(principal, {
      campaignId: input.campaignId,
      sessionId: input.sessionId,
      encounterRunId: input.encounterRunId,
      rollRequestId: input.rollRequestId,
      expectedRevision: input.expectedRevision,
      expectedRollVersion: input.expectedRollVersion,
      idempotencyKey: input.idempotencyKey,
    });

    const p = result.payload;
    const summary =
      (p.result as { summaryPt?: string } | null | undefined)?.summaryPt ??
      `Rolagem ${String(p.rollRequestId)} resolvida`;

    return {
      text: `${summary} (rev ${String(p.newRevision)}${result.replay ? ", replay idempotente" : ""}${p.alreadyResolved ? ", já resolvida" : ""}).`,
      structuredContent: p,
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input.campaignId,
      action: "mcp.write.resolve_pending_roll",
      origin: principal.origin,
      resourceId: input.encounterRunId,
      outcome: handled.auditOutcome,
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}
