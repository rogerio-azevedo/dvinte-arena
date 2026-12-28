import { z } from "zod";
import {
  ABSENT_PLAYER_DELEGATE_SCOPE,
  ABSENT_PLAYER_MCP_TOOL_NAMES,
  absentPlayerCombatActionSchema,
} from "@/lib/game/gm-copilot/absent-player-delegation";
import type { CombatAction } from "@/lib/rules/types";
import {
  executeAbsentPcCombatActionForMcp,
  getAbsentPcTurnContextForMcp,
  resolveAbsentPcPendingRollForMcp,
} from "./absent-player-delegation";
import { writeCopilotAuditLog, type VerifiedMcpPrincipal } from "./grants";
import {
  handleToolException,
  idempotencyKeySchema,
  McpDomainValidationError,
  type ToolOutcome,
} from "./tools";

function parseStrictInput<T>(schema: z.ZodType<T>, raw: unknown): T {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    const path = first?.path?.length ? `${first.path.join(".")}: ` : "";
    throw new McpDomainValidationError(
      "INVALID_INPUT",
      first ? `${path}${first.message}` : "Parâmetros inválidos.",
      { status: 400 },
    );
  }
  return parsed.data;
}

// =========================================================================
// Schemas Zod estritos — Ferramentas MCP para PC Ausente
// (escopo independente session:combat:delegate:absent-player)
// =========================================================================

export const getAbsentPcTurnContextInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    sessionId: z.uuid("sessionId deve ser um UUID válido."),
    encounterRunId: z.uuid("encounterRunId deve ser um UUID válido."),
    combatantId: z.string().trim().min(1).max(100),
  })
  .strict();

export const executeAbsentPcCombatActionInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    sessionId: z.uuid("sessionId deve ser um UUID válido."),
    encounterRunId: z.uuid("encounterRunId deve ser um UUID válido."),
    combatantId: z.string().trim().min(1).max(100),
    expectedRevision: z
      .number()
      .int()
      .min(
        1,
        "expectedRevision é obrigatório (consulte get_absent_pc_turn_context antes de agir).",
      ),
    idempotencyKey: idempotencyKeySchema,
    actionKey: z.string().trim().min(4).max(120).optional(),
    action: absentPlayerCombatActionSchema.optional(),
    tacticalNotePrivate: z.string().trim().max(280).optional(),
  })
  .strict()
  .refine(
    (v) => Boolean(v.actionKey || v.action),
    "Informe actionKey (preferencial) ou action correspondente a uma entrada exata de legalActions.",
  );

export const resolveAbsentPcPendingRollInputSchema = z
  .object({
    campaignId: z.uuid("campaignId deve ser um UUID válido."),
    sessionId: z.uuid("sessionId deve ser um UUID válido."),
    encounterRunId: z.uuid("encounterRunId deve ser um UUID válido."),
    combatantId: z.string().trim().min(1).max(100),
    rollRequestId: z.string().trim().min(1).max(120),
    expectedRevision: z
      .number()
      .int()
      .min(
        1,
        "expectedRevision é obrigatório (consulte get_absent_pc_turn_context antes de agir).",
      ),
    expectedRollVersion: z.number().int().min(1).optional(),
    idempotencyKey: idempotencyKeySchema,
  })
  .strict();

const DENIED_DOMAIN_CODES = new Set([
  "ABSENT_PC_COPILOT_DISABLED",
  "INSUFFICIENT_SCOPE",
  "GRANT_NOT_FOUND",
  "ROLE_REVOKED",
  "NO_ACTIVE_COPILOT_PC_LEASE",
  "LEASE_CONTROLLER_MISMATCH",
  "CLIENT_MISMATCH",
  "GRANT_MISMATCH",
  "LEASE_SCOPE_KIND_NOT_ALLOWED",
  "OWNER_MEMBER_REVOKED",
  "OWNER_COPILOT_OPT_IN_REQUIRED",
  "PC_LEASE_RESOURCE_FORBIDDEN",
  "ROLL_ACTOR_MISMATCH",
]);

const CONFLICT_DOMAIN_CODES = new Set([
  "SESSION_PAUSED",
  "COMBAT_NOT_ACTIVE",
  "ENCOUNTER_RUN_MISMATCH",
  "PENDING_HELLFIRE_SHIELD_OWNER_ONLY",
  "LEASE_SCOPE_MISMATCH",
  "LEASE_EXPIRED",
  "LEASE_TURN_BOUNDARY_EXCEEDED",
  "LEASE_ROUND_LIMIT_EXCEEDED",
  "OWNER_RETURNED",
  "PRESENCE_INDETERMINATE",
  "CAMPAIGN_COPILOT_POLICY_DISALLOWED",
  "OWNER_POLICY_CHANGED",
  "PENDING_ROLL_BLOCKING",
  "NOT_COMBATANT_TURN",
  "MAX_ACTIONS_PER_TURN_EXCEEDED",
  "ROLL_VERSION_CONFLICT",
  "ROLL_NOT_AVAILABLE_YET",
]);

function classifyAbsentPlayerAuditOutcome(
  errorCode: string,
  fallback: "denied" | "conflict" | "rate_limited" | "error",
): "denied" | "conflict" | "rate_limited" | "error" {
  if (fallback === "rate_limited") return "rate_limited";
  if (DENIED_DOMAIN_CODES.has(errorCode)) return "denied";
  if (CONFLICT_DOMAIN_CODES.has(errorCode)) return "conflict";
  return fallback;
}

// =========================================================================
// Metadados prontos para integração serial em lib/server/gm-copilot/mcp-handler.ts
// =========================================================================

export const ABSENT_PLAYER_MCP_TOOL_DEFINITIONS = [
  {
    name: ABSENT_PLAYER_MCP_TOOL_NAMES.getTurnContext,
    title: "Consultar turno e percepção de personagem ausente autorizado",
    description:
      "Consulta o turno ou rolagem pendente de um herói de jogador comprovadamente ausente com concessão específica do Mestre para este cliente OAuth, retornando exclusivamente a percepção do próprio personagem (combatant_perception), os limites de recursos consentidos pelo dono e a lista fechada de legalActions calculadas pelo motor do DVinte. Requer MCP_ABSENT_PLAYER_COPILOT_ENABLED=true e escopos session:read + session:combat:delegate:absent-player.",
    requiredScopes: ["session:read", ABSENT_PLAYER_DELEGATE_SCOPE] as const,
    inputSchema: getAbsentPcTurnContextInputSchema,
    annotations: {
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: ABSENT_PLAYER_MCP_TOOL_NAMES.executeCombatAction,
    title: "Executar ação legal de personagem ausente autorizado",
    description:
      "Submete uma ação presente em legalActions (via actionKey ou objeto action exato) para um herói de jogador ausente com opt-in prévio do dono e concessão de turno único do Mestre vinculada a este cliente OAuth. O motor do DVinte valida percepção, limites de recursos, presença ausente e executa todas as rolagens/efeitos sem alterar posse da ficha. Exige expectedRevision, idempotencyKey e escopos session:read + session:combat:delegate:absent-player.",
    requiredScopes: ["session:read", ABSENT_PLAYER_DELEGATE_SCOPE] as const,
    inputSchema: executeAbsentPcCombatActionInputSchema,
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: ABSENT_PLAYER_MCP_TOOL_NAMES.resolvePendingRoll,
    title: "Resolver rolagem pendente de personagem ausente autorizado",
    description:
      "Solicita ao motor canônico do DVinte a resolução de um pedido de rolagem interativa pendente exclusivamente para um herói de jogador ausente com opt-in prévio do dono e concessão ativa do Mestre para este cliente OAuth. Nunca aceita valores de dado do cliente, nunca faz segunda rolagem para pedido liquidado e nunca acessa rolagens de outros participantes. Exige expectedRevision, idempotencyKey e escopos session:read + session:combat:delegate:absent-player.",
    requiredScopes: ["session:read", ABSENT_PLAYER_DELEGATE_SCOPE] as const,
    inputSchema: resolveAbsentPcPendingRollInputSchema,
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
] as const;

// =========================================================================
// Handlers MCP isolados — Escopo session:combat:delegate:absent-player
// =========================================================================

export async function runGetAbsentPcTurnContext(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof getAbsentPcTurnContextInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    const parsed = parseStrictInput(getAbsentPcTurnContextInputSchema, input);
    const payload = await getAbsentPcTurnContextForMcp(principal, parsed);

    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: parsed.campaignId,
      action: "mcp.read.get_absent_pc_turn_context",
      origin: principal.origin,
      resourceId: parsed.encounterRunId,
      outcome: "ok",
    });

    const waitingActor = Boolean(payload.waitingForAbsentPcActor);
    const waitingRoll = Boolean(payload.waitingForAbsentPcRoll);
    const combatantName = String(payload.combatantName ?? "Herói");
    const legalCount = Array.isArray(payload.legalActions)
      ? payload.legalActions.length
      : 0;
    const pendingRollCount = Array.isArray(payload.pendingRolls)
      ? payload.pendingRolls.length
      : 0;

    return {
      text: waitingRoll
        ? `Rolagem(ns) interativa(s) pendente(s) para ${combatantName} (${pendingRollCount} pedido(s), rev ${String(payload.revision)}). Use resolve_absent_pc_pending_roll.`
        : waitingActor
          ? `Turno autorizado para personagem ausente ${combatantName} (Rodada ${String(payload.round)}, rev ${String(payload.revision)}). ${legalCount} ação(ões) legal(is) disponível(is).`
          : String(payload.instructions ?? `Aguardando turno de ${combatantName}.`),
      structuredContent: payload,
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input?.campaignId ?? null,
      action: "mcp.read.get_absent_pc_turn_context",
      origin: principal.origin,
      resourceId: input?.encounterRunId ?? null,
      outcome: classifyAbsentPlayerAuditOutcome(handled.errorCode, handled.auditOutcome),
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

export async function runExecuteAbsentPcCombatAction(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof executeAbsentPcCombatActionInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    const parsed = parseStrictInput(executeAbsentPcCombatActionInputSchema, input);
    const result = await executeAbsentPcCombatActionForMcp(principal, {
      campaignId: parsed.campaignId,
      sessionId: parsed.sessionId,
      encounterRunId: parsed.encounterRunId,
      combatantId: parsed.combatantId,
      expectedRevision: parsed.expectedRevision,
      idempotencyKey: parsed.idempotencyKey,
      actionKey: parsed.actionKey,
      action: parsed.action as CombatAction | undefined,
      tacticalNotePrivate: parsed.tacticalNotePrivate,
    });

    const p = result.payload;
    const actionDesc = String(
      (p.actionExecuted as { description?: string } | undefined)?.description ??
        "ação executada",
    );
    const completedNote =
      p.leaseStatus === "completed"
        ? ` [Concessão de turno único encerrada: ${String(p.leaseCompletedReason ?? "turn_ended")}]`
        : "";

    return {
      text:
        `Motor DVinte executou "${actionDesc}" para o personagem ausente ${String(p.combatantName)} ` +
        `(rev ${String(p.newRevision)}${result.replay ? ", replay idempotente" : ""}).${completedNote}`,
      structuredContent: p,
    };
  } catch (err) {
    const handled = handleToolException(err);
    await writeCopilotAuditLog({
      correlationId: principal.correlationId,
      userId: principal.userId,
      clientId: principal.clientId,
      campaignId: input?.campaignId ?? null,
      action: "mcp.write.execute_absent_pc_combat_action",
      origin: principal.origin,
      resourceId: input?.encounterRunId ?? null,
      outcome: classifyAbsentPlayerAuditOutcome(handled.errorCode, handled.auditOutcome),
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}

export async function runResolveAbsentPcPendingRoll(
  principal: VerifiedMcpPrincipal,
  input: z.infer<typeof resolveAbsentPcPendingRollInputSchema>,
): Promise<ToolOutcome<Record<string, unknown>>> {
  try {
    const parsed = parseStrictInput(resolveAbsentPcPendingRollInputSchema, input);
    const result = await resolveAbsentPcPendingRollForMcp(principal, {
      campaignId: parsed.campaignId,
      sessionId: parsed.sessionId,
      encounterRunId: parsed.encounterRunId,
      combatantId: parsed.combatantId,
      rollRequestId: parsed.rollRequestId,
      expectedRevision: parsed.expectedRevision,
      expectedRollVersion: parsed.expectedRollVersion,
      idempotencyKey: parsed.idempotencyKey,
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
      campaignId: input?.campaignId ?? null,
      action: "mcp.write.resolve_absent_pc_pending_roll",
      origin: principal.origin,
      resourceId: input?.encounterRunId ?? null,
      outcome: classifyAbsentPlayerAuditOutcome(handled.errorCode, handled.auditOutcome),
      errorCode: handled.errorCode,
    });
    return handled.outcome;
  }
}
