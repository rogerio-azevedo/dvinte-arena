import { z } from "zod";

export type GmSessionPresenceState = "online" | "absent" | "indeterminate";

/** Intervalo padrão de heartbeat emitido pela aba autenticada aberta na Mesa. */
export const SESSION_PRESENCE_HEARTBEAT_INTERVAL_MS = 15_000;

/** Janela em que um heartbeat ativo mantém o participante como Online. */
export const SESSION_PRESENCE_ONLINE_TTL_MS = 45_000;

/**
 * Janela de tolerância após expirar o TTL (entre 45s e 75s) antes de declarar Ausente.
 * Durante essa janela o estado é `indeterminate`, o que NUNCA autoriza controle temporário.
 */
export const SESSION_PRESENCE_GRACE_WINDOW_MS = 30_000;

/**
 * Janela inicial logo após abrir a sessão para membros que ainda não enviaram o primeiro
 * heartbeat: permanece `indeterminate` (nunca `absent`) para evitar substituição precipitada.
 */
export const SESSION_PRESENCE_JOIN_GRACE_MS = 30_000;

/** Retenção máxima de registros obsoletos de heartbeat na tabela de presença. */
export const SESSION_PRESENCE_RETENTION_MS = 24 * 60 * 60 * 1000;

export const SESSION_PRESENCE_LABELS: Record<GmSessionPresenceState, string> = {
  online: "Online",
  absent: "Ausente",
  indeterminate: "Indeterminado",
};

export interface SessionPresenceTabSample {
  clientTabId: string;
  visibilityState: "visible" | "hidden";
  lastHeartbeatAtMs: number;
  disconnectedAtMs: number | null;
}

/**
 * Agrega múltiplas abas/dispositivos do MESMO usuário autenticado nesta sessão específica.
 * Regras fail-closed:
 * - Se o rastreamento de presença não estiver disponível -> `indeterminate`.
 * - Se QUALQUER aba não desconectada tiver heartbeat <= 45s -> `online`.
 * - Se QUALQUER aba não desconectada estiver na janela de tolerância (45s..75s) -> `indeterminate`.
 * - Se o usuário já teve presença nesta sessão e todas as abas saíram ou passaram de 75s -> `absent`.
 * - Se o usuário nunca enviou heartbeat nesta sessão:
 *   - dentro dos primeiros 30s após `sessionOpenedAtMs` -> `indeterminate`;
 *   - após 30s sem nenhum heartbeat próprio na sessão -> `absent`.
 */
export function evaluateMemberSessionPresence(params: {
  tabs: readonly SessionPresenceTabSample[];
  sessionOpenedAtMs: number;
  nowMs: number;
  presenceTrackingAvailable?: boolean;
}): GmSessionPresenceState {
  if (params.presenceTrackingAvailable === false) {
    return "indeterminate";
  }

  const { tabs, sessionOpenedAtMs, nowMs } = params;
  const maxGraceMs = SESSION_PRESENCE_ONLINE_TTL_MS + SESSION_PRESENCE_GRACE_WINDOW_MS;

  let hasGraceTab = false;
  for (const tab of tabs) {
    if (tab.disconnectedAtMs !== null) continue;
    const ageMs = nowMs - tab.lastHeartbeatAtMs;
    if (ageMs <= SESSION_PRESENCE_ONLINE_TTL_MS) {
      return "online";
    }
    if (ageMs <= maxGraceMs) {
      hasGraceTab = true;
    }
  }

  if (hasGraceTab) {
    return "indeterminate";
  }

  if (tabs.length > 0) {
    return "absent";
  }

  if (nowMs - sessionOpenedAtMs < SESSION_PRESENCE_JOIN_GRACE_MS) {
    return "indeterminate";
  }

  return "absent";
}

/**
 * Schema estrito para heartbeat enviado pela aba autenticada na mesa.
 * `.strict()` impede que clientes enviem campos forjados como `userId` ou `role`.
 */
export const sessionPresenceHeartbeatSchema = z
  .object({
    clientTabId: z
      .string()
      .trim()
      .regex(/^[a-zA-Z0-9_-]{8,64}$/, "Identificador de aba inválido."),
    status: z.enum(["active", "leave"]).default("active"),
    visibilityState: z.enum(["visible", "hidden"]).default("visible"),
  })
  .strict();

export type SessionPresenceHeartbeatInput = z.infer<typeof sessionPresenceHeartbeatSchema>;
