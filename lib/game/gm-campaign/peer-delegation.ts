import { z } from "zod";
import { currentActor, getLegalActions } from "@/lib/rules/combat/engine";
import type { PendingRollRequest } from "@/lib/rules/interactive-rolls/types";
import type { CombatAction, CombatState, Combatant } from "@/lib/rules/types";
import {
  actionKindsForResources,
  classifyCombatAction,
  DEFAULT_CONSERVATIVE_ACTION_KINDS,
  DEFAULT_CONSERVATIVE_RESOURCE_KINDS,
  DEFAULT_GM_PC_RESOURCE_PERMISSIONS,
  gmPcResourcePermissionsSchema,
  PC_RESOURCE_LABELS,
  resourcePermissionsToKinds,
  type GmPcActionKind,
  type GmPcLeaseStatus,
  type GmPcResourceKind,
  type GmPcResourcePermissions,
} from "./pc-control";

// =========================================================================
// Origem da concessão — diferencia delegação voluntária de ausência
// =========================================================================

/**
 * Diferencia explicitamente a origem da concessão temporária de um PC:
 * - `absence_takeover`: tomada de controle por ausência confirmada (Mestre / IA local / Copiloto);
 *   revogada automaticamente quando o dono volta a ficar `online`.
 * - `voluntary_peer`: delegação voluntária do dono para um colega da mesma Mesa;
 *   pode iniciar com ambos online e PERMANECE ativa mesmo com a aba do dono aberta.
 *   Encerra apenas por Retomar controle (dono), Devolver controle (colega),
 *   Revogar (Mestre), expiração (TTL) ou fim do escopo.
 */
export type GmPcControlGrantOrigin = "absence_takeover" | "voluntary_peer";

export function shouldPresenceAutoRevokeGrant(
  origin: GmPcControlGrantOrigin,
): boolean {
  return origin === "absence_takeover";
}

// =========================================================================
// Tipos canônicos — Convite, Aceite, Devolução, Revogação, Prazo e Retomada
// =========================================================================

export type PeerDelegationInviteStatus =
  | "pending"
  | "accepted"
  | "declined"
  | "expired";

export type PeerDelegationInviteResolutionReason =
  | "accepted"
  | "recipient_declined"
  | "owner_cancelled"
  | "gm_cancelled"
  | "invite_ttl_expired"
  | "owner_lost_control"
  | "session_closed"
  | "encounter_ended";

export type PeerDelegationScopeKind =
  | "single_turn"
  | "max_rounds"
  | "until_encounter_end"
  | "until_reclaimed";

export type PeerDelegationTerminationReason =
  | "owner_reclaimed"
  | "delegate_returned"
  | "gm_revoked"
  | "ttl_expired"
  | "turn_ended"
  | "aoo_resolved"
  | "round_limit_reached"
  | "encounter_ended"
  | "session_closed"
  | "member_revoked"
  | "owner_lost_hero"
  | "ops_rollback";

export type PeerDelegationNonCombatCapability =
  | "sheet_edit"
  | "shop"
  | "transfer"
  | "private_notes"
  | "other_participant_data"
  | "sub_delegate";

export const DEFAULT_PEER_INVITE_TTL_MINUTES = 5;
export const MAX_PEER_INVITE_TTL_MINUTES = 30;
export const DEFAULT_PEER_DELEGATION_TTL_MINUTES = 60;
export const MAX_PEER_DELEGATION_TTL_MINUTES = 180;

export const PEER_DELEGATION_SCOPE_LABELS: Record<PeerDelegationScopeKind, string> = {
  single_turn: "Apenas este turno",
  max_rounds: "Limite de rodadas",
  until_encounter_end: "Até o fim do encontro",
  until_reclaimed: "Até eu retomar controle",
};

export const PEER_DELEGATION_INVITE_STATUS_LABELS: Record<
  PeerDelegationInviteStatus,
  string
> = {
  pending: "Aguardando aceite",
  accepted: "Aceito",
  declined: "Recusado / Cancelado",
  expired: "Expirado",
};

export const PEER_DELEGATION_TERMINATION_LABELS: Record<
  PeerDelegationTerminationReason,
  string
> = {
  owner_reclaimed: "Dono retomou o controle",
  delegate_returned: "Colega devolveu o controle",
  gm_revoked: "Mestre encerrou a delegação",
  ttl_expired: "Prazo da delegação expirado",
  turn_ended: "Turno concluído",
  aoo_resolved: "Reação resolvida",
  round_limit_reached: "Limite de rodadas atingido",
  encounter_ended: "Encontro encerrado",
  session_closed: "Sessão encerrada",
  member_revoked: "Membro removido da campanha",
  owner_lost_hero: "Titularidade do personagem alterada",
  ops_rollback: "Recurso desativado pelo servidor",
};

export const PEER_DELEGATION_CONSERVATIVE_ACTIONS: readonly GmPcActionKind[] = [
  ...DEFAULT_CONSERVATIVE_ACTION_KINDS,
];

export const PEER_DELEGATION_CONSERVATIVE_RESOURCES: readonly GmPcResourceKind[] = [
  ...DEFAULT_CONSERVATIVE_RESOURCE_KINDS,
];

// =========================================================================
// Schemas Zod estritos (contratos de entrada)
// =========================================================================

const ID_PATTERN = /^[a-zA-Z0-9_-]{1,100}$/;

export const createPeerDelegationOfferSchema = z
  .object({
    gmHeroId: z.string().trim().min(1).max(100),
    recipientUserId: z.string().trim().min(1).max(100),
    scopeKind: z
      .enum(["single_turn", "max_rounds", "until_encounter_end", "until_reclaimed"])
      .default("until_encounter_end"),
    maxRoundsCount: z.number().int().min(1).max(10).optional(),
    ttlMinutes: z
      .number()
      .int()
      .min(5)
      .max(MAX_PEER_DELEGATION_TTL_MINUTES)
      .default(DEFAULT_PEER_DELEGATION_TTL_MINUTES),
    inviteTtlMinutes: z
      .number()
      .int()
      .min(1)
      .max(MAX_PEER_INVITE_TTL_MINUTES)
      .default(DEFAULT_PEER_INVITE_TTL_MINUTES),
    allowedResources: gmPcResourcePermissionsSchema.default({
      ...DEFAULT_GM_PC_RESOURCE_PERMISSIONS,
    }),
    note: z.string().trim().max(240).optional(),
    expectedRevision: z.number().int().min(1),
    idempotencyKey: z.string().regex(ID_PATTERN, "Chave de idempotência inválida."),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (val.scopeKind === "max_rounds" && val.maxRoundsCount === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["maxRoundsCount"],
        message: "Informe o número máximo de rodadas (1 a 10).",
      });
    }
  });

export type CreatePeerDelegationOfferInput = z.infer<
  typeof createPeerDelegationOfferSchema
>;

export const respondPeerDelegationInviteSchema = z
  .object({
    action: z.enum(["accept", "decline", "cancel"]),
    expectedRevision: z.number().int().min(1),
    idempotencyKey: z.string().regex(ID_PATTERN, "Chave de idempotência inválida."),
    reason: z.string().trim().max(240).optional(),
  })
  .strict();

export type RespondPeerDelegationInviteInput = z.infer<
  typeof respondPeerDelegationInviteSchema
>;

export const terminatePeerDelegationSchema = z
  .object({
    action: z.enum(["reclaim", "return", "revoke"]),
    expectedRevision: z.number().int().min(1).optional(),
    idempotencyKey: z
      .string()
      .regex(ID_PATTERN, "Chave de idempotência inválida.")
      .optional(),
    reason: z.string().trim().max(240).optional(),
  })
  .strict();

export type TerminatePeerDelegationInput = z.infer<
  typeof terminatePeerDelegationSchema
>;

export const peerDelegatedActionEnvelopeSchema = z
  .object({
    actingAsCombatantId: z.string().trim().min(1).max(100),
    expectedRevision: z.number().int().min(1),
    idempotencyKey: z.string().regex(ID_PATTERN, "Chave de idempotência inválida."),
  })
  .strict();

export type PeerDelegatedActionEnvelopeMeta = z.infer<
  typeof peerDelegatedActionEnvelopeSchema
>;

// =========================================================================
// Registros de domínio e visões públicas seguras
// =========================================================================

export interface PeerDelegationInviteRecord {
  id: string;
  campaignId: string;
  sessionId: string;
  encounterRunId: string | null;
  gmHeroId: string;
  combatantId: string;
  heroName: string;
  ownerUserId: string;
  ownerAlias: string;
  recipientUserId: string;
  recipientAlias: string;
  grantOrigin: "voluntary_peer";
  scopeKind: PeerDelegationScopeKind;
  maxRoundsCount: number | null;
  ttlMinutes: number;
  allowedResources: GmPcResourcePermissions;
  note: string | null;
  status: PeerDelegationInviteStatus;
  resolutionReason: PeerDelegationInviteResolutionReason | null;
  resolvedByUserId: string | null;
  acceptedLeaseId: string | null;
  createdAtMs: number;
  expiresAtMs: number;
  resolvedAtMs: number | null;
  revision: number;
}

export interface PeerDelegationLeaseRecord {
  id: string;
  inviteId: string;
  campaignId: string;
  sessionId: string;
  encounterRunId: string | null;
  gmHeroId: string;
  combatantId: string;
  heroName: string;
  grantedByUserId: string;
  ownerUserId: string;
  ownerAlias: string;
  recipientUserId: string;
  recipientAlias: string;
  controller: "peer_player";
  grantOrigin: "voluntary_peer";
  scopeKind: PeerDelegationScopeKind;
  allowedResources: GmPcResourcePermissions;
  allowedActionKinds: readonly GmPcActionKind[];
  allowedResourceKinds: readonly GmPcResourceKind[];
  note: string | null;
  startRound: number | null;
  startTurnIndex: number | null;
  maxRound: number | null;
  status: GmPcLeaseStatus;
  terminationReason: PeerDelegationTerminationReason | null;
  terminatedByUserId: string | null;
  revision: number;
  createdAtMs: number;
  expiresAtMs: number;
  revokedAtMs: number | null;
  completedAtMs: number | null;
}

export interface PublicPeerDelegationInviteView {
  id: string;
  encounterRunId: string | null;
  gmHeroId: string;
  combatantId: string;
  heroName: string;
  ownerUserId: string;
  ownerAlias: string;
  recipientUserId: string;
  recipientAlias: string;
  grantOrigin: "voluntary_peer";
  scopeKind: PeerDelegationScopeKind;
  maxRoundsCount: number | null;
  ttlMinutes: number;
  allowedResources: GmPcResourcePermissions;
  allowedResourceKinds: GmPcResourceKind[];
  note: string | null;
  status: PeerDelegationInviteStatus;
  createdAt: string;
  expiresAt: string;
  revision: number;
}

export interface PublicPeerDelegationLeaseView {
  id: string;
  inviteId: string;
  encounterRunId: string | null;
  gmHeroId: string;
  combatantId: string;
  heroName: string;
  ownerUserId: string;
  ownerAlias: string;
  recipientUserId: string;
  recipientAlias: string;
  controller: "peer_player";
  grantOrigin: "voluntary_peer";
  scopeKind: PeerDelegationScopeKind;
  allowedResources: GmPcResourcePermissions;
  allowedResourceKinds: GmPcResourceKind[];
  note: string | null;
  startRound: number | null;
  maxRound: number | null;
  expiresAt: string;
  revision: number;
}

export interface PeerDelegationControlAttribution {
  mode: "peer_player";
  grantOrigin: "voluntary_peer";
  leaseId: string;
  combatantId: string;
  heroName: string;
  ownerUserId: string;
  ownerAlias: string;
  actingUserId: string;
  actingUserAlias: string;
}

// =========================================================================
// Helpers de normalização, permissões, bloqueios e formatação de auditoria
// =========================================================================

export function normalizePeerResourcePermissions(
  raw?: Partial<GmPcResourcePermissions> | null,
): GmPcResourcePermissions {
  return {
    allowConsumables: Boolean(raw?.allowConsumables),
    allowSpellSlots: Boolean(raw?.allowSpellSlots),
    allowDailyAbilities: Boolean(raw?.allowDailyAbilities),
    allowArtifactPowers: Boolean(raw?.allowArtifactPowers),
  };
}

export function computePeerDelegationPermissions(
  allowedResources: GmPcResourcePermissions,
): {
  allowedActionKinds: GmPcActionKind[];
  allowedResourceKinds: GmPcResourceKind[];
} {
  const normalized = normalizePeerResourcePermissions(allowedResources);
  return {
    allowedActionKinds: actionKindsForResources(normalized),
    allowedResourceKinds: resourcePermissionsToKinds(normalized),
  };
}

export function isPeerDelegationLeaseCurrentlyValid(
  lease: Pick<
    PeerDelegationLeaseRecord,
    "status" | "expiresAtMs" | "encounterRunId" | "scopeKind"
  >,
  nowMs: number,
  activeEncounterRunId?: string | null,
): boolean {
  if (lease.status !== "active") return false;
  if (lease.expiresAtMs <= nowMs) return false;
  if (
    activeEncounterRunId !== undefined &&
    lease.encounterRunId !== null &&
    activeEncounterRunId !== null &&
    lease.encounterRunId !== activeEncounterRunId
  ) {
    return false;
  }
  return true;
}

export function isPeerDelegatedActionPermitted(
  action: CombatAction,
  actor: Combatant,
  lease: Pick<
    PeerDelegationLeaseRecord,
    "allowedResources" | "allowedActionKinds" | "allowedResourceKinds"
  >,
): { ok: true } | { ok: false; reason: string; resourceKind: GmPcResourceKind } {
  const cls = classifyCombatAction(action, actor);
  if (cls.alwaysSafeFallback) {
    return { ok: true };
  }

  // Troca/descarte permanente de arma nunca é permitido em delegação temporária.
  if (cls.actionKind === "weapon_swap") {
    return {
      ok: false,
      resourceKind: "none",
      reason:
        "Trocar ou largar equipamento permanente não é permitido na delegação temporária.",
    };
  }

  const normalized = normalizePeerResourcePermissions(lease.allowedResources);
  const effectiveActions = new Set<GmPcActionKind>(
    actionKindsForResources(normalized).filter((kind) =>
      lease.allowedActionKinds.includes(kind),
    ),
  );
  const effectiveResources = new Set<GmPcResourceKind>(
    resourcePermissionsToKinds(normalized).filter(
      (kind) => kind === "none" || lease.allowedResourceKinds.includes(kind),
    ),
  );

  if (!effectiveActions.has(cls.actionKind)) {
    return {
      ok: false,
      resourceKind: cls.resourceKind,
      reason: `Ação não autorizada nesta delegação temporária (${cls.labelPt}).`,
    };
  }

  if (!effectiveResources.has(cls.resourceKind)) {
    const resLabel =
      cls.resourceKind === "none" ? cls.labelPt : PC_RESOURCE_LABELS[cls.resourceKind];
    return {
      ok: false,
      resourceKind: cls.resourceKind,
      reason: `Recurso não liberado pelo dono nesta delegação: ${resLabel}.`,
    };
  }

  return { ok: true };
}

export function filterLegalActionsForPeerDelegation(
  legalActions: readonly CombatAction[],
  actor: Combatant,
  lease: Pick<
    PeerDelegationLeaseRecord,
    "allowedResources" | "allowedActionKinds" | "allowedResourceKinds"
  >,
): CombatAction[] {
  return legalActions.filter(
    (action) => action.type!=="major-cloak-command"&&action.spellId!=="align-weapon"&&isPeerDelegatedActionPermitted(action, actor, lease).ok,
  );
}

/**
 * Descreve se uma ação exige confirmação explícita vinculada ao ator antes de gastar
 * recursos finitos (slots, consumíveis, usos diários, artefatos).
 */
export function describeActionResourceSpend(
  action: CombatAction,
  actor?: Combatant,
): {
  requiresConfirmation: boolean;
  resourceKind: GmPcResourceKind;
  labelPt: string;
} {
  const cls = classifyCombatAction(action, actor);
  if (cls.resourceKind === "none") {
    return {
      requiresConfirmation: false,
      resourceKind: "none",
      labelPt: cls.labelPt,
    };
  }
  return {
    requiresConfirmation: true,
    resourceKind: cls.resourceKind,
    labelPt: PC_RESOURCE_LABELS[cls.resourceKind],
  };
}

/**
 * Guarda explícita contra ações fora do recorte de combate na delegação entre colegas:
 * a concessão nunca dá acesso a edição de ficha, loja/compras, transferências,
 * notas privadas, dados de outros participantes ou subdelegação.
 */
export function assertPeerDelegationNonCombatForbidden(
  capability: PeerDelegationNonCombatCapability,
): { authorized: false; status: 403; code: string; message: string } {
  switch (capability) {
    case "sheet_edit":
      return {
        authorized: false,
        status: 403,
        code: "PEER_DELEGATION_SHEET_EDIT_FORBIDDEN",
        message: "Delegação temporária não permite editar a ficha do personagem.",
      };
    case "shop":
      return {
        authorized: false,
        status: 403,
        code: "PEER_DELEGATION_SHOP_FORBIDDEN",
        message: "Delegação temporária não permite compras ou vendas na loja.",
      };
    case "transfer":
      return {
        authorized: false,
        status: 403,
        code: "PEER_DELEGATION_TRANSFER_FORBIDDEN",
        message: "Delegação temporária não permite transferir itens ou ouro.",
      };
    case "private_notes":
      return {
        authorized: false,
        status: 403,
        code: "PEER_DELEGATION_PRIVATE_NOTES_FORBIDDEN",
        message: "Delegação temporária não dá acesso a notas privadas do personagem.",
      };
    case "other_participant_data":
      return {
        authorized: false,
        status: 403,
        code: "PEER_DELEGATION_OTHER_PARTICIPANT_FORBIDDEN",
        message: "Delegação temporária não dá acesso a dados de outros participantes.",
      };
    case "sub_delegate":
      return {
        authorized: false,
        status: 403,
        code: "SUBDELEGATION_FORBIDDEN",
        message: "Não é permitido subdelegar um personagem recebido por delegação.",
      };
  }
}

export function formatPeerDelegatedEventSummary(params: {
  heroName: string;
  actingUserAlias: string;
  summaryLine: string;
}): string {
  const { heroName, actingUserAlias, summaryLine } = params;
  const tag = `[Delegado · ${heroName} comandado por ${actingUserAlias}]`;
  return summaryLine.includes(tag) ? summaryLine : `${tag} ${summaryLine}`;
}

export function buildPeerDelegationAttribution(
  lease: Pick<
    PeerDelegationLeaseRecord,
    "id" | "combatantId" | "heroName" | "ownerUserId" | "ownerAlias" | "recipientUserId" | "recipientAlias"
  >,
): PeerDelegationControlAttribution {
  return {
    mode: "peer_player",
    grantOrigin: "voluntary_peer",
    leaseId: lease.id,
    combatantId: lease.combatantId,
    heroName: lease.heroName,
    ownerUserId: lease.ownerUserId,
    ownerAlias: lease.ownerAlias,
    actingUserId: lease.recipientUserId,
    actingUserAlias: lease.recipientAlias,
  };
}

// =========================================================================
// Resolver central de autorização para Delegação Voluntária entre Colegas
// =========================================================================

export type PeerDelegationControlIntent =
  | "combat_action"
  | "aoo_reaction"
  | "hellfire_shield_reaction"
  | "legal_actions_view";

export interface ResolvePeerDelegationControlInput {
  featureEnabled: boolean;
  campaignId: string;
  sessionId: string;
  sessionPhase: "scene" | "combat" | "paused" | "closed";
  encounterRunId: string;
  combat: CombatState;
  nowMs: number;
  requesterUserId: string;
  requesterRole: "gm" | "player";
  intent: PeerDelegationControlIntent;
  targetCombatant: Combatant;
  /** Membro dono atual do personagem (fonte de verdade da campanha). */
  ownerMember?: {
    userId: string;
    status: "active" | "revoked";
  } | null;
  /** Membro solicitante (colega ou dono). */
  requesterMember?: {
    userId: string;
    role: "gm" | "player";
    status: "active" | "revoked";
  } | null;
  /** Lease voluntária entre colegas ativa para este combatente (se existir). */
  activePeerLease?: PeerDelegationLeaseRecord | null;
  /** Indica se existe outra concessão temporária ativa (ex.: Mestre/IA por ausência). */
  hasOtherActiveTemporaryController?: boolean;
}

export type PeerDelegationControlResolution =
  | {
      authorized: true;
      mode: "owner" | "peer_delegate";
      lease?: PeerDelegationLeaseRecord;
    }
  | {
      authorized: false;
      status: 400 | 403 | 409;
      code: string;
      message: string;
      shouldExpireLeaseId?: string;
      shouldRevokeLeaseId?: string;
      shouldRevokeReason?: PeerDelegationTerminationReason;
    };

/**
 * Resolve o controlador efetivo de um PC levando em conta delegação voluntária entre colegas.
 *
 * Invariantes:
 * - Diferente da tomada de controle por ausência (`absence_takeover`), a presença `online`
 *   do dono NÃO revoga a delegação voluntária (`voluntary_peer`): o dono pode manter sua aba
 *   aberta enquanto o colega aceito comanda o personagem.
 * - Apenas UM controlador efetivo por personagem: enquanto uma delegação voluntária válida
 *   estiver ativa, o dono deve clicar em "Retomar controle" antes de agir (evita comandos duplos).
 * - Se a feature flag estiver desligada (`featureEnabled = false`), falha fechado para o colega
 *   sem bloquear o dono de jogar ou retomar controle.
 */
export function resolvePeerDelegationActorControl(
  input: ResolvePeerDelegationControlInput,
): PeerDelegationControlResolution {
  const {
    featureEnabled,
    campaignId,
    sessionId,
    sessionPhase,
    encounterRunId,
    combat,
    nowMs,
    requesterUserId,
    requesterRole,
    intent,
    targetCombatant,
    ownerMember,
    requesterMember,
    activePeerLease,
    hasOtherActiveTemporaryController = false,
  } = input;

  if (targetCombatant.team !== "party" || !targetCombatant.ownerId) {
    return {
      authorized: false,
      status: 403,
      code: "NOT_PLAYER_HERO",
      message: "Delegação entre colegas aplica-se apenas a personagens de jogadores.",
    };
  }

  if (requesterMember && requesterMember.status !== "active") {
    return {
      authorized: false,
      status: 403,
      code: "MEMBER_REVOKED",
      message: "Seu acesso a esta campanha foi revogado.",
    };
  }

  const isOwner = requesterUserId === targetCombatant.ownerId;

  // Avalia validade estrita da lease voluntária se existir
  const hasLivePeerLease = Boolean(
    activePeerLease && activePeerLease.status === "active",
  );

  // 1) Solicitante é o DONO do personagem
  if (isOwner) {
    if (ownerMember && ownerMember.status !== "active") {
      return {
        authorized: false,
        status: 403,
        code: "MEMBER_REVOKED",
        message: "Seu acesso a esta campanha foi revogado.",
      };
    }
    if (hasOtherActiveTemporaryController) {
      return {
        authorized: false,
        status: 409,
        code: "OTHER_CONTROLLER_ACTIVE",
        message:
          "Há um controle temporário ativo sobre seu personagem; retome o controle antes de agir.",
      };
    }
    if (
      featureEnabled &&
      hasLivePeerLease &&
      activePeerLease &&
      activePeerLease.expiresAtMs > nowMs &&
      activePeerLease.ownerUserId === targetCombatant.ownerId &&
      activePeerLease.campaignId === campaignId &&
      activePeerLease.sessionId === sessionId &&
      (activePeerLease.encounterRunId === null ||
        activePeerLease.encounterRunId === encounterRunId)
    ) {
      // Enquanto a delegação voluntária estiver válida, apenas o colega aceito age.
      // O dono mantém sua aba aberta e usa "Retomar controle" para encerrar a transferência.
      return {
        authorized: false,
        status: 409,
        code: "DELEGATED_TO_PEER_RECLAIM_FIRST",
        message: `${targetCombatant.name} está sob delegação voluntária para ${activePeerLease.recipientAlias}. Use "Retomar controle" para voltar a comandá-lo.`,
      };
    }
    return { authorized: true, mode: "owner" };
  }

  // 2) Solicitante NÃO é o dono — verifica se é o colega aceito em uma delegação voluntária válida
  if (requesterRole !== "player") {
    return {
      authorized: false,
      status: 403,
      code: "PEER_DELEGATION_PLAYER_ONLY",
      message: "Delegação entre colegas só pode ser exercida pelo jogador destinatário.",
    };
  }

  if (!featureEnabled) {
    return {
      authorized: false,
      status: 403,
      code: "PEER_DELEGATION_DISABLED",
      message: "Delegação temporária entre colegas está desligada neste ambiente.",
    };
  }

  if (sessionPhase !== "combat" || combat.status !== "active") {
    return {
      authorized: false,
      status: 409,
      code: "COMBAT_NOT_ACTIVE",
      message: "Não há combate ativo no momento.",
    };
  }

  if (!activePeerLease || activePeerLease.status !== "active") {
    return {
      authorized: false,
      status: 403,
      code: "FORBIDDEN_OTHER_PLAYER_PC",
      message:
        intent === "aoo_reaction" || intent === "hellfire_shield_reaction"
          ? "Esta reação pertence a outro jogador."
          : "Você não possui delegação ativa para comandar este personagem.",
    };
  }

  if (activePeerLease.recipientUserId !== requesterUserId) {
    return {
      authorized: false,
      status: 403,
      code: "FORBIDDEN_OTHER_PLAYER_PC",
      message: "A delegação deste personagem foi concedida a outro colega.",
    };
  }

  if (hasOtherActiveTemporaryController) {
    return {
      authorized: false,
      status: 409,
      code: "CONFLICTING_ACTIVE_CONTROLLER",
      message: "Outro controlador temporário está ativo para este personagem.",
    };
  }

  // Escopo estrito
  if (
    activePeerLease.campaignId !== campaignId ||
    activePeerLease.sessionId !== sessionId ||
    activePeerLease.combatantId !== targetCombatant.id ||
    activePeerLease.gmHeroId !== targetCombatant.id ||
    activePeerLease.ownerUserId !== targetCombatant.ownerId ||
    (activePeerLease.encounterRunId !== null &&
      activePeerLease.encounterRunId !== encounterRunId)
  ) {
    return {
      authorized: false,
      status: 409,
      code: "DELEGATION_SCOPE_MISMATCH",
      message: "A delegação não corresponde a este encontro ou personagem.",
    };
  }

  // Dono ainda precisa ser membro ativo da campanha
  if (ownerMember && ownerMember.status !== "active") {
    return {
      authorized: false,
      status: 403,
      code: "OWNER_MEMBER_REVOKED",
      message: "O dono deste personagem não está mais ativo na campanha.",
      shouldRevokeLeaseId: activePeerLease.id,
      shouldRevokeReason: "member_revoked",
    };
  }

  // Prazo (TTL)
  if (activePeerLease.expiresAtMs <= nowMs) {
    return {
      authorized: false,
      status: 409,
      code: "DELEGATION_EXPIRED",
      message: "O prazo da delegação temporária expirou.",
      shouldExpireLeaseId: activePeerLease.id,
    };
  }

  // Limite de turno / rodadas
  if (activePeerLease.scopeKind === "single_turn") {
    const sameTurn =
      activePeerLease.startRound !== null &&
      activePeerLease.startTurnIndex !== null &&
      combat.round === activePeerLease.startRound &&
      combat.turnIndex === activePeerLease.startTurnIndex;
    const isSameTurnPendingReaction =
      ((combat.pendingAoo && combat.pendingAoo.reactorId === targetCombatant.id) ||
        (combat.pendingHellfireShield &&
          combat.pendingHellfireShield.defenderId === targetCombatant.id)) &&
      activePeerLease.startRound !== null &&
      activePeerLease.startTurnIndex !== null &&
      combat.round === activePeerLease.startRound &&
      combat.turnIndex === activePeerLease.startTurnIndex;
    if (!sameTurn && !isSameTurnPendingReaction) {
      return {
        authorized: false,
        status: 409,
        code: "DELEGATION_TURN_BOUNDARY_EXCEEDED",
        message: "A delegação de turno único já se encerrou.",
        shouldExpireLeaseId: activePeerLease.id,
      };
    }
  } else if (
    activePeerLease.scopeKind === "max_rounds" &&
    activePeerLease.maxRound !== null &&
    combat.round > activePeerLease.maxRound
  ) {
    return {
      authorized: false,
      status: 409,
      code: "DELEGATION_ROUND_LIMIT_EXCEEDED",
      message: "O limite de rodadas da delegação foi atingido.",
      shouldExpireLeaseId: activePeerLease.id,
    };
  }

  return {
    authorized: true,
    mode: "peer_delegate",
    lease: activePeerLease,
  };
}

/**
 * Validação central completa para execução de `combat_action` por dono ou colega delegado:
 * 1) Confirma vínculo estrito entre `actingAsCombatantId` (ator exibido no seletor) e `action.actorId`;
 * 2) Confirma turno / reação pendente segundo a iniciativa canônica;
 * 3) Revalida controlador efetivo, validade, escopo e permissões de recursos;
 * 4) Verifica legalidade canônica em `getLegalActions`.
 */
export function assertPeerDelegatedCombatActionAuthorized(
  input: Omit<ResolvePeerDelegationControlInput, "intent" | "targetCombatant"> & {
    action: CombatAction;
    actingAsCombatantId: string;
  },
): PeerDelegationControlResolution {
  const { combat, action, actingAsCombatantId } = input;

  if (!actingAsCombatantId || actingAsCombatantId !== action.actorId) {
    return {
      authorized: false,
      status: 409,
      code: "ACTING_ACTOR_MISMATCH",
      message:
        "O ator selecionado na interface não corresponde ao personagem desta ação. Sincronize e tente novamente.",
    };
  }

  const isHellfireShield = Boolean(combat.pendingHellfireShield);
  const isAoo = Boolean(combat.pendingAoo);

  let targetCombatant: Combatant | undefined;
  let intent: PeerDelegationControlIntent = "combat_action";

  if (isHellfireShield) {
    intent = "hellfire_shield_reaction";
    targetCombatant = combat.combatants.find(
      (c) => c.id === combat.pendingHellfireShield!.defenderId,
    );
    if (!targetCombatant) {
      return {
        authorized: false,
        status: 400,
        code: "INVALID_HELLFIRE_DEFENDER",
        message: "Defensor de Escudo Infernal inválido.",
      };
    }
    if (action.actorId !== targetCombatant.id) {
      return {
        authorized: false,
        status: 400,
        code: "REACTION_ACTOR_MISMATCH",
        message: "Ator da reação não corresponde ao Escudo Infernal pendente.",
      };
    }
  } else if (isAoo) {
    intent = "aoo_reaction";
    targetCombatant = combat.combatants.find(
      (c) => c.id === combat.pendingAoo!.reactorId,
    );
    if (!targetCombatant) {
      return {
        authorized: false,
        status: 400,
        code: "INVALID_AOO_REACTOR",
        message: "Reator de AoO inválido.",
      };
    }
    if (action.actorId !== targetCombatant.id) {
      return {
        authorized: false,
        status: 400,
        code: "AOO_ACTOR_MISMATCH",
        message: "Ator da reação não corresponde ao AoO pendente.",
      };
    }
  } else {
    targetCombatant = currentActor(combat);
    if (action.actorId !== targetCombatant.id) {
      return {
        authorized: false,
        status: 409,
        code: "NOT_ACTOR_TURN",
        message: "Não é o turno deste personagem na ordem de iniciativa.",
      };
    }
  }

  const control = resolvePeerDelegationActorControl({
    ...input,
    intent,
    targetCombatant,
  });
  if (!control.authorized) {
    return control;
  }

  if (control.mode === "peer_delegate" && control.lease) {
    const perm = isPeerDelegatedActionPermitted(
      action,
      targetCombatant,
      control.lease,
    );
    if (!perm.ok) {
      return {
        authorized: false,
        status: 403,
        code: "PEER_DELEGATION_RESOURCE_FORBIDDEN",
        message: perm.reason,
      };
    }

    const legal = getLegalActions(combat, targetCombatant.id);
    const hasLegalMatch = legal.some(
      (candidate) =>
        candidate.type === action.type &&
        candidate.actorId === action.actorId &&
        (action.targetId === undefined || candidate.targetId === action.targetId) &&
        (action.spellId === undefined || candidate.spellId === action.spellId) &&
        (action.itemId === undefined || candidate.itemId === action.itemId),
    );
    if (!hasLegalMatch) {
      return {
        authorized: false,
        status: 400,
        code: "ILLEGAL_COMBAT_ACTION",
        message: "Ação ilegal para o estado atual do combate.",
      };
    }
  }

  return control;
}

/**
 * Autorização de resolução de rolagem interativa pendente considerando delegação entre colegas:
 * - Nunca permite segunda rolagem para o mesmo pedido já resolvido (`409`).
 * - Enquanto há delegação voluntária válida, SOMENTE o colega aceito pode rolar (`source: "delegated"`).
 * - Se o dono tentar rolar sem retomar controle, recebe `409 DELEGATED_TO_PEER_RECLAIM_FIRST`.
 * - Assim que a delegação termina (retomada/devolução/revogação/expiração), a rolagem volta
 *   imediatamente ao dono (`source: "manual"`), bloqueando o ex-colega (`403`).
 */
export function authorizePeerDelegatedRollResolution(input: {
  featureEnabled: boolean;
  request: PendingRollRequest;
  actorCombatant?: Combatant | null;
  requesterRole: "player" | "gm";
  requesterUserId: string;
  nowMs: number;
  encounterRunId: string;
  activePeerLease?: PeerDelegationLeaseRecord | null;
  hasOtherActiveTemporaryController?: boolean;
}):
  | { ok: true; source: "manual" | "delegated"; actingLease?: PeerDelegationLeaseRecord }
  | { ok: false; status: 403 | 409; code: string; error: string } {
  const {
    featureEnabled,
    request,
    actorCombatant,
    requesterRole,
    requesterUserId,
    nowMs,
    encounterRunId,
    activePeerLease,
    hasOtherActiveTemporaryController = false,
  } = input;

  if (request.status !== "pending") {
    return {
      ok: false,
      status: 409,
      code: "ROLL_ALREADY_RESOLVED",
      error: "Este pedido de rolagem já foi resolvido ou encerrado.",
    };
  }

  const liveOwnerId = actorCombatant
    ? (actorCombatant.ownerId ?? null)
    : (request.authorizedOwnerUserId ?? null);
  const isLivePlayerOwned = actorCombatant
    ? Boolean(actorCombatant.ownerId || actorCombatant.kind === "pc")
    : request.authorizedController === "player";

  if (requesterRole !== "player" || !isLivePlayerOwned || !liveOwnerId) {
    return {
      ok: false,
      status: 403,
      code: "ROLL_NOT_DELEGABLE_PLAYER_PC",
      error: "Esta rolagem não pertence a um personagem de jogador delegável.",
    };
  }

  const validPeerLease =
    featureEnabled &&
    activePeerLease &&
    activePeerLease.status === "active" &&
    activePeerLease.expiresAtMs > nowMs &&
    activePeerLease.combatantId === request.actorId &&
    activePeerLease.ownerUserId === liveOwnerId &&
    (activePeerLease.encounterRunId === null ||
      activePeerLease.encounterRunId === encounterRunId)
      ? activePeerLease
      : null;

  if (requesterUserId === liveOwnerId) {
    if (hasOtherActiveTemporaryController) {
      return {
        ok: false,
        status: 409,
        code: "OTHER_CONTROLLER_ACTIVE",
        error:
          "Controle temporário ativo neste personagem; retome o controle antes de rolar.",
      };
    }
    if (validPeerLease) {
      return {
        ok: false,
        status: 409,
        code: "DELEGATED_TO_PEER_RECLAIM_FIRST",
        error: `Controle delegado para ${validPeerLease.recipientAlias}; use "Retomar controle" antes de rolar.`,
      };
    }
    return { ok: true, source: "manual" };
  }

  if (validPeerLease && validPeerLease.recipientUserId === requesterUserId) {
    if (hasOtherActiveTemporaryController) {
      return {
        ok: false,
        status: 409,
        code: "CONFLICTING_ACTIVE_CONTROLLER",
        error: "Outro controlador temporário está ativo para este personagem.",
      };
    }
    return { ok: true, source: "delegated", actingLease: validPeerLease };
  }

  return {
    ok: false,
    status: 403,
    code: "ROLL_FORBIDDEN",
    error: "Apenas o controlador efetivo deste personagem pode resolver esta rolagem.",
  };
}

/**
 * Avalia pós-ação se a delegação voluntária atingiu o fim do escopo,
 * preservando sempre a ordem de iniciativa intacta.
 */
export function evaluatePostActionPeerDelegationCompletion(params: {
  lease: PeerDelegationLeaseRecord;
  prevRound: number;
  prevTurnIndex: number;
  wasPendingAoo: boolean;
  wasPendingHellfireShield?: boolean;
  nextCombat: CombatState;
}): { shouldComplete: boolean; reason?: PeerDelegationTerminationReason } {
  const {
    lease,
    prevRound,
    prevTurnIndex,
    wasPendingAoo,
    wasPendingHellfireShield = false,
    nextCombat,
  } = params;

  if (nextCombat.status !== "active") {
    if (lease.scopeKind !== "until_reclaimed") {
      return { shouldComplete: true, reason: "encounter_ended" };
    }
    if (lease.encounterRunId !== null) {
      return { shouldComplete: true, reason: "encounter_ended" };
    }
    return { shouldComplete: false };
  }

  if (lease.scopeKind === "single_turn") {
    if (wasPendingAoo && !nextCombat.pendingAoo) {
      return { shouldComplete: true, reason: "aoo_resolved" };
    }
    if (wasPendingHellfireShield && !nextCombat.pendingHellfireShield) {
      return { shouldComplete: true, reason: "aoo_resolved" };
    }
    if (nextCombat.round !== prevRound || nextCombat.turnIndex !== prevTurnIndex) {
      return { shouldComplete: true, reason: "turn_ended" };
    }
  }

  if (
    lease.scopeKind === "max_rounds" &&
    lease.maxRound !== null &&
    nextCombat.round > lease.maxRound
  ) {
    return { shouldComplete: true, reason: "round_limit_reached" };
  }

  return { shouldComplete: false };
}

// =========================================================================
// Conversores para projeção pública segura (sem vazar dados privados)
// =========================================================================

export function toPublicPeerDelegationInviteView(
  invite: PeerDelegationInviteRecord,
): PublicPeerDelegationInviteView {
  const normalized = normalizePeerResourcePermissions(invite.allowedResources);
  return {
    id: invite.id,
    encounterRunId: invite.encounterRunId,
    gmHeroId: invite.gmHeroId,
    combatantId: invite.combatantId,
    heroName: invite.heroName,
    ownerUserId: invite.ownerUserId,
    ownerAlias: invite.ownerAlias,
    recipientUserId: invite.recipientUserId,
    recipientAlias: invite.recipientAlias,
    grantOrigin: "voluntary_peer",
    scopeKind: invite.scopeKind,
    maxRoundsCount: invite.maxRoundsCount,
    ttlMinutes: invite.ttlMinutes,
    allowedResources: normalized,
    allowedResourceKinds: resourcePermissionsToKinds(normalized),
    note: invite.note,
    status: invite.status,
    createdAt: new Date(invite.createdAtMs).toISOString(),
    expiresAt: new Date(invite.expiresAtMs).toISOString(),
    revision: invite.revision,
  };
}

export function toPublicPeerDelegationLeaseView(
  lease: PeerDelegationLeaseRecord,
): PublicPeerDelegationLeaseView {
  const normalized = normalizePeerResourcePermissions(lease.allowedResources);
  return {
    id: lease.id,
    inviteId: lease.inviteId,
    encounterRunId: lease.encounterRunId,
    gmHeroId: lease.gmHeroId,
    combatantId: lease.combatantId,
    heroName: lease.heroName,
    ownerUserId: lease.ownerUserId,
    ownerAlias: lease.ownerAlias,
    recipientUserId: lease.recipientUserId,
    recipientAlias: lease.recipientAlias,
    controller: "peer_player",
    grantOrigin: "voluntary_peer",
    scopeKind: lease.scopeKind,
    allowedResources: normalized,
    allowedResourceKinds: [...lease.allowedResourceKinds],
    note: lease.note,
    startRound: lease.startRound,
    maxRound: lease.maxRound,
    expiresAt: new Date(lease.expiresAtMs).toISOString(),
    revision: lease.revision,
  };
}
