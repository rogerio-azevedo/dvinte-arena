import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
} from "drizzle-orm/pg-core";
import type { GmSessionPhase } from "@/lib/game/gm-campaign/types";
import type {
  CampaignHeroScope,
  CharacterGlobalScope,
  GmCopilotScope,
} from "@/lib/game/gm-copilot/scopes";
import { session, user } from "./auth";
import { character } from "./characters";
import { gmCampaign, gmEncounterRun, gmHero, gmSession } from "./gm-campaigns";

const time = (name: string) => timestamp(name, { withTimezone: true });

// =========================================================================
// Tabelas Better Auth JWT + OAuth 2.1 Provider (@better-auth/mcp 1.7.31)
// =========================================================================

export const jwks = pgTable("jwks", {
  id: text("id").primaryKey(),
  publicKey: text("public_key").notNull(),
  privateKey: text("private_key").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  expiresAt: timestamp("expires_at"),
  alg: text("alg"),
  crv: text("crv"),
});

export const oauthClient = pgTable(
  "oauth_client",
  {
    id: text("id").primaryKey(),
    clientId: text("client_id").notNull().unique(),
    clientSecret: text("client_secret"),
    clientDiscoveryId: text("client_discovery_id"),
    disabled: boolean("disabled").default(false),
    skipConsent: boolean("skip_consent"),
    enableEndSession: boolean("enable_end_session"),
    subjectType: text("subject_type"),
    scopes: text("scopes").array(),
    clientCredentialsScopes: text("client_credentials_scopes").array(),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at"),
    updatedAt: timestamp("updated_at"),
    name: text("name"),
    uri: text("uri"),
    icon: text("icon"),
    contacts: text("contacts").array(),
    tos: text("tos"),
    policy: text("policy"),
    softwareId: text("software_id"),
    softwareVersion: text("software_version"),
    softwareStatement: text("software_statement"),
    redirectUris: text("redirect_uris").array().notNull(),
    postLogoutRedirectUris: text("post_logout_redirect_uris").array(),
    backchannelLogoutUri: text("backchannel_logout_uri"),
    backchannelLogoutSessionRequired: boolean("backchannel_logout_session_required"),
    tokenEndpointAuthMethod: text("token_endpoint_auth_method"),
    applicationType: text("application_type"),
    jwks: text("jwks"),
    jwksUri: text("jwks_uri"),
    grantTypes: text("grant_types").array(),
    responseTypes: text("response_types").array(),
    requirePKCE: boolean("require_pkce"),
    dpopBoundAccessTokens: boolean("dpop_bound_access_tokens").default(false),
    referenceId: text("reference_id"),
    metadata: jsonb("metadata"),
  },
  (t) => [index("oauth_client_user_idx").on(t.userId)],
);

export const oauthResource = pgTable("oauth_resource", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull().unique(),
  name: text("name").notNull(),
  accessTokenTtl: integer("access_token_ttl"),
  refreshTokenTtl: integer("refresh_token_ttl"),
  signingAlgorithm: text("signing_algorithm"),
  signingKeyId: text("signing_key_id"),
  allowedScopes: text("allowed_scopes").array(),
  customClaims: jsonb("custom_claims"),
  dpopBoundAccessTokensRequired: boolean("dpop_bound_access_tokens_required").default(false),
  disabled: boolean("disabled").default(false),
  createdAt: timestamp("created_at"),
  updatedAt: timestamp("updated_at"),
  policyVersion: integer("policy_version").default(1),
  metadata: jsonb("metadata"),
});

export const oauthClientResource = pgTable(
  "oauth_client_resource",
  {
    id: text("id").primaryKey(),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: "cascade" }),
    resourceId: text("resource_id")
      .notNull()
      .references(() => oauthResource.identifier, { onDelete: "cascade" }),
    metadata: jsonb("metadata"),
    createdAt: timestamp("created_at"),
  },
  (t) => [
    unique("oauth_client_resource_unique").on(t.clientId, t.resourceId),
    index("oauth_client_resource_client_idx").on(t.clientId),
    index("oauth_client_resource_resource_idx").on(t.resourceId),
  ],
);

export const oauthRefreshToken = pgTable(
  "oauth_refresh_token",
  {
    id: text("id").primaryKey(),
    token: text("token").notNull().unique(),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: "cascade" }),
    sessionId: text("session_id").references(() => session.id, { onDelete: "set null" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    referenceId: text("reference_id"),
    authorizationCodeId: text("authorization_code_id"),
    resources: text("resources").array(),
    requestedUserInfoClaims: text("requested_user_info_claims").array(),
    expiresAt: timestamp("expires_at"),
    createdAt: timestamp("created_at"),
    revoked: timestamp("revoked"),
    rotatedAt: timestamp("rotated_at"),
    rotationReplayResponse: text("rotation_replay_response"),
    rotationReplayExpiresAt: timestamp("rotation_replay_expires_at"),
    authTime: timestamp("auth_time"),
    confirmation: jsonb("confirmation"),
    scopes: text("scopes").array().notNull(),
  },
  (t) => [
    index("oauth_refresh_token_client_idx").on(t.clientId),
    index("oauth_refresh_token_user_idx").on(t.userId),
    index("oauth_refresh_token_auth_code_idx").on(t.authorizationCodeId),
  ],
);

export const oauthAccessToken = pgTable(
  "oauth_access_token",
  {
    id: text("id").primaryKey(),
    token: text("token").unique(),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: "cascade" }),
    sessionId: text("session_id").references(() => session.id, { onDelete: "set null" }),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    referenceId: text("reference_id"),
    authorizationCodeId: text("authorization_code_id"),
    resources: text("resources").array(),
    requestedUserInfoClaims: text("requested_user_info_claims").array(),
    refreshId: text("refresh_id").references(() => oauthRefreshToken.id, {
      onDelete: "cascade",
    }),
    expiresAt: timestamp("expires_at"),
    createdAt: timestamp("created_at"),
    revoked: timestamp("revoked"),
    confirmation: jsonb("confirmation"),
    scopes: text("scopes").array().notNull(),
  },
  (t) => [
    index("oauth_access_token_client_idx").on(t.clientId),
    index("oauth_access_token_user_idx").on(t.userId),
    index("oauth_access_token_refresh_idx").on(t.refreshId),
    index("oauth_access_token_auth_code_idx").on(t.authorizationCodeId),
  ],
);

export const oauthConsent = pgTable(
  "oauth_consent",
  {
    id: text("id").primaryKey(),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: "cascade" }),
    userId: text("user_id").references(() => user.id, { onDelete: "cascade" }),
    referenceId: text("reference_id"),
    resources: text("resources").array(),
    requestedUserInfoClaims: text("requested_user_info_claims").array(),
    scopes: text("scopes").array().notNull(),
    createdAt: timestamp("created_at"),
    updatedAt: timestamp("updated_at"),
  },
  (t) => [
    index("oauth_consent_client_idx").on(t.clientId),
    index("oauth_consent_user_idx").on(t.userId),
  ],
);

export const oauthClientAssertion = pgTable("oauth_client_assertion", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at").notNull(),
});

// =========================================================================
// Tabelas DVinte Copiloto do Mestre (grants por campanha, idempotência, auditoria)
// =========================================================================

export const gmCopilotGrant = pgTable(
  "gm_copilot_grant",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: "cascade" }),
    clientName: text("client_name").notNull(),
    campaignId: text("campaign_id")
      .notNull()
      .references(() => gmCampaign.id, { onDelete: "cascade" }),
    resource: text("resource").notNull(),
    scopes: text("scopes").array().$type<GmCopilotScope[]>().notNull(),
    expiresAt: time("expires_at").notNull(),
    revokedAt: time("revoked_at"),
    lastUsedAt: time("last_used_at"),
    createdAt: time("created_at").defaultNow().notNull(),
    updatedAt: time("updated_at").defaultNow().notNull(),
  },
  (t) => [
    index("gm_copilot_grant_lookup_idx").on(
      t.userId,
      t.clientId,
      t.campaignId,
      t.resource,
    ),
    index("gm_copilot_grant_user_idx").on(t.userId, t.revokedAt),
    index("gm_copilot_grant_campaign_idx").on(t.campaignId),
  ],
);

export const gmCopilotIdempotency = pgTable(
  "gm_copilot_idempotency",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    clientId: text("client_id").notNull(),
    campaignId: text("campaign_id")
      .notNull()
      .references(() => gmCampaign.id, { onDelete: "cascade" }),
    operation: text("operation").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    payloadHash: text("payload_hash").notNull(),
    resourceId: text("resource_id"),
    responseJson: jsonb("response_json").$type<Record<string, unknown>>().notNull(),
    createdAt: time("created_at").defaultNow().notNull(),
    expiresAt: time("expires_at").notNull(),
  },
  (t) => [
    unique("gm_copilot_idempotency_unique").on(
      t.userId,
      t.clientId,
      t.campaignId,
      t.operation,
      t.idempotencyKey,
    ),
    index("gm_copilot_idempotency_expires_idx").on(t.expiresAt),
  ],
);

export type GmCopilotAuditOutcome =
  | "ok"
  | "denied"
  | "conflict"
  | "rate_limited"
  | "error";

export const gmCopilotAuditLog = pgTable(
  "gm_copilot_audit_log",
  {
    id: text("id").primaryKey(),
    correlationId: text("correlation_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    clientId: text("client_id").notNull(),
    campaignId: text("campaign_id"),
    action: text("action").notNull(),
    origin: text("origin"),
    resourceId: text("resource_id"),
    outcome: text("outcome").$type<GmCopilotAuditOutcome>().notNull(),
    errorCode: text("error_code"),
    createdAt: time("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("gm_copilot_audit_user_time_idx").on(t.userId, t.createdAt),
    index("gm_copilot_audit_campaign_time_idx").on(t.campaignId, t.createdAt),
    index("gm_copilot_audit_corr_idx").on(t.correlationId),
  ],
);

/**
 * Configuração explícita de Copiloto ao vivo por sessão aberta (Fatia 3A+).
 * Sempre desligado por padrão; ativado manualmente pelo Mestre na UI da sessão
 * e desligado atomicamente ao encerrar a sessão (`close_session`).
 */
export const gmSessionCopilotConfig = pgTable(
  "gm_session_copilot_config",
  {
    sessionId: text("session_id")
      .primaryKey()
      .references(() => gmSession.id, { onDelete: "cascade" }),
    campaignId: text("campaign_id")
      .notNull()
      .references(() => gmCampaign.id, { onDelete: "cascade" }),
    readEnabled: boolean("read_enabled").notNull().default(false),
    proposeEnabled: boolean("propose_enabled").notNull().default(false),
    enabledByUserId: text("enabled_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    enabledAt: time("enabled_at"),
    expiresAt: time("expires_at"),
    updatedAt: time("updated_at").defaultNow().notNull(),
  },
  (t) => [
    index("gm_session_copilot_campaign_read_idx").on(t.campaignId, t.readEnabled),
  ],
);

export type GmCopilotProposalKind = "engine_command" | "read_aloud_card";
export type GmCopilotProposalInvalidationPolicy =
  | "strict_revision"
  | "phase_only"
  | "soft_warn";
export type GmCopilotProposalStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "expired"
  | "superseded"
  | "failed";

/**
 * Fila privada de propostas ao vivo do Copiloto (Fatia 3B).
 * Nenhuma proposta é aplicada ou exibida aos jogadores até aprovação autenticada do Mestre via UI web.
 */
export const gmCopilotProposal = pgTable(
  "gm_copilot_proposal",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references(() => gmCampaign.id, { onDelete: "cascade" }),
    sessionId: text("session_id")
      .notNull()
      .references(() => gmSession.id, { onDelete: "cascade" }),
    batchId: text("batch_id"),
    batchTitle: text("batch_title"),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    clientId: text("client_id").notNull(),
    kind: text("kind").$type<GmCopilotProposalKind>().notNull(),
    title: text("title").notNull(),
    commandJson: jsonb("command_json").$type<Record<string, unknown>>().notNull(),
    safetySummary: text("safety_summary").notNull(),
    previewJson: jsonb("preview_json").$type<Record<string, unknown>>().notNull(),
    baseRevision: integer("base_revision").notNull(),
    basePhase: text("base_phase").$type<GmSessionPhase>().notNull(),
    invalidationPolicy: text("invalidation_policy")
      .$type<GmCopilotProposalInvalidationPolicy>()
      .notNull(),
    status: text("status")
      .$type<GmCopilotProposalStatus>()
      .notNull()
      .default("pending"),
    expiresAt: time("expires_at").notNull(),
    resolvedAt: time("resolved_at"),
    resolvedByUserId: text("resolved_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    executionResultJson: jsonb("execution_result_json").$type<Record<
      string,
      unknown
    > | null>(),
    createdAt: time("created_at").defaultNow().notNull(),
    updatedAt: time("updated_at").defaultNow().notNull(),
  },
  (t) => [
    index("gm_copilot_proposal_session_status_idx").on(
      t.sessionId,
      t.status,
      t.createdAt,
    ),
    index("gm_copilot_proposal_session_batch_idx").on(t.sessionId, t.batchId),
    index("gm_copilot_proposal_expires_idx").on(t.expiresAt),
  ],
);

export type GmCopilotDraftKind = "session_recap";
export type GmCopilotDraftStatus = "draft" | "loaded" | "dismissed";

/**
 * Área de staging privada do Copiloto para rascunhos que nunca devem ser publicados diretamente
 * (ex.: recap pós-sessão carregável no SessionWrapUpModal antes de salvar em gm_session_recap).
 */
export const gmCopilotDraft = pgTable(
  "gm_copilot_draft",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references(() => gmCampaign.id, { onDelete: "cascade" }),
    sessionId: text("session_id")
      .notNull()
      .references(() => gmSession.id, { onDelete: "cascade" }),
    kind: text("kind").$type<GmCopilotDraftKind>().notNull().default("session_recap"),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    clientId: text("client_id").notNull(),
    payloadJson: jsonb("payload_json").$type<Record<string, unknown>>().notNull(),
    status: text("status").$type<GmCopilotDraftStatus>().notNull().default("draft"),
    expiresAt: time("expires_at").notNull(),
    createdAt: time("created_at").defaultNow().notNull(),
    updatedAt: time("updated_at").defaultNow().notNull(),
  },
  (t) => [
    index("gm_copilot_draft_session_kind_idx").on(t.sessionId, t.kind, t.status),
    index("gm_copilot_draft_expires_idx").on(t.expiresAt),
  ],
);

export type GmCopilotDelegationStatus =
  | "active"
  | "paused_for_gm"
  | "revoked"
  | "completed"
  | "expired";

export interface GmCopilotDelegationTurnState {
  round: number;
  turnIndex: number;
  actorId: string;
  actionsCount: number;
  acknowledgedTriggers?: string[];
}

/**
 * Contrato/lease de delegação tática por encontro ativo (Fatia 3C).
 * Sempre desligado por padrão; vinculado estritamente a 1 encounterRunId, 1 cliente OAuth
 * e a uma lista fechada de combatantIds sem dono jogador (`!ownerId`).
 * Encerrado atomicamente ao finalizar o encontro ou fechar a sessão.
 */
export const gmCopilotCombatDelegation = pgTable(
  "gm_copilot_combat_delegation",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references(() => gmCampaign.id, { onDelete: "cascade" }),
    sessionId: text("session_id")
      .notNull()
      .references(() => gmSession.id, { onDelete: "cascade" }),
    encounterRunId: text("encounter_run_id")
      .notNull()
      .references(() => gmEncounterRun.id, { onDelete: "cascade" }),
    grantedByUserId: text("granted_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    allowedClientId: text("allowed_client_id").notNull(),
    status: text("status")
      .$type<GmCopilotDelegationStatus>()
      .notNull()
      .default("active"),
    pauseReason: text("pause_reason"),
    delegatedCombatantIds: text("delegated_combatant_ids").array().notNull(),
    directiveJson: jsonb("directive_json").$type<Record<string, unknown>>().notNull(),
    turnStateJson: jsonb("turn_state_json").$type<GmCopilotDelegationTurnState | null>(),
    expiresAt: time("expires_at").notNull(),
    revokedAt: time("revoked_at"),
    completedAt: time("completed_at"),
    createdAt: time("created_at").defaultNow().notNull(),
    updatedAt: time("updated_at").defaultNow().notNull(),
  },
  (t) => [
    index("gm_copilot_delegation_run_status_idx").on(t.encounterRunId, t.status),
    index("gm_copilot_delegation_session_status_idx").on(t.sessionId, t.status),
    index("gm_copilot_delegation_expires_idx").on(t.expiresAt),
  ],
);

// =========================================================================
// Economia & Inventário via MCP — Grants Granulares, Permissão GM e Cestas
// =========================================================================

export type McpCharacterContextType = "global" | "gm_hero";
export type McpCampaignHeroAccessMode = "owner" | "gm_authorized";
export type McpShopCartQuoteStatus =
  | "pending_approval"
  | "approved"
  | "executed"
  | "rejected"
  | "expired"
  | "stale";

/**
 * Grant explícito por personagem GLOBAL (`character`), estritamente para o próprio dono (`userId`).
 * Ser Mestre em uma campanha NUNCA cria nem libera grant em personagem global de terceiros.
 */
export const mcpCharacterGrant = pgTable(
  "mcp_character_grant",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: "cascade" }),
    clientName: text("client_name").notNull(),
    characterId: text("character_id")
      .notNull()
      .references(() => character.id, { onDelete: "cascade" }),
    resource: text("resource").notNull(),
    scopes: text("scopes").array().$type<CharacterGlobalScope[]>().notNull(),
    expiresAt: time("expires_at").notNull(),
    revokedAt: time("revoked_at"),
    lastUsedAt: time("last_used_at"),
    createdAt: time("created_at").defaultNow().notNull(),
    updatedAt: time("updated_at").defaultNow().notNull(),
  },
  (t) => [
    index("mcp_character_grant_lookup_idx").on(
      t.userId,
      t.clientId,
      t.characterId,
      t.resource,
    ),
    index("mcp_character_grant_user_idx").on(t.userId, t.revokedAt),
    index("mcp_character_grant_char_idx").on(t.characterId),
  ],
);

/**
 * Permissão explícita e revogável concedida pelo DONO de um `gm_hero` ao Mestre ativo da campanha
 * para consultar e/ou operar loja/equipamento daquela ficha específica na campanha.
 * 100% separada de controle temporário de combate (`gm_pc_control_lease`).
 */
export const gmHeroShopPermission = pgTable(
  "gm_hero_shop_permission",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references(() => gmCampaign.id, { onDelete: "cascade" }),
    heroId: text("hero_id")
      .notNull()
      .references(() => gmHero.id, { onDelete: "cascade" }),
    ownerUserId: text("owner_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    allowRead: boolean("allow_read").notNull().default(true),
    allowWrite: boolean("allow_write").notNull().default(false),
    maxCartGp: integer("max_cart_gp"),
    expiresAt: time("expires_at").notNull(),
    revokedAt: time("revoked_at"),
    createdAt: time("created_at").defaultNow().notNull(),
    updatedAt: time("updated_at").defaultNow().notNull(),
  },
  (t) => [
    index("gm_hero_shop_perm_campaign_hero_idx").on(
      t.campaignId,
      t.heroId,
      t.revokedAt,
    ),
    index("gm_hero_shop_perm_owner_idx").on(t.ownerUserId, t.revokedAt),
  ],
);

/**
 * Grant explícito por herói de campanha (`gm_hero`), vinculado a `(userId, clientId, campaignId, heroId)`.
 * - `accessMode = "owner"`: o principal OAuth é o próprio dono do `gm_hero` (jogador ou Mestre).
 * - `accessMode = "gm_authorized"`: o principal OAuth é Mestre ativo da campanha e depende em tempo
 *   real de `gm_hero_shop_permission` ativa emitida pelo dono do herói.
 */
export const mcpCampaignHeroGrant = pgTable(
  "mcp_campaign_hero_grant",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: "cascade" }),
    clientName: text("client_name").notNull(),
    campaignId: text("campaign_id")
      .notNull()
      .references(() => gmCampaign.id, { onDelete: "cascade" }),
    heroId: text("hero_id")
      .notNull()
      .references(() => gmHero.id, { onDelete: "cascade" }),
    accessMode: text("access_mode").$type<McpCampaignHeroAccessMode>().notNull(),
    resource: text("resource").notNull(),
    scopes: text("scopes").array().$type<CampaignHeroScope[]>().notNull(),
    expiresAt: time("expires_at").notNull(),
    revokedAt: time("revoked_at"),
    lastUsedAt: time("last_used_at"),
    createdAt: time("created_at").defaultNow().notNull(),
    updatedAt: time("updated_at").defaultNow().notNull(),
  },
  (t) => [
    index("mcp_campaign_hero_grant_lookup_idx").on(
      t.userId,
      t.clientId,
      t.campaignId,
      t.heroId,
      t.resource,
    ),
    index("mcp_campaign_hero_grant_user_idx").on(t.userId, t.revokedAt),
    index("mcp_campaign_hero_grant_hero_idx").on(t.campaignId, t.heroId),
  ],
);

/**
 * Cotação/prévia de cesta de loja + aprovação verificável pelo usuário autenticado no DVinte.
 * Criar uma prévia NUNCA altera a ficha; execução exige `status = 'approved'` gravado via sessão web
 * (nunca boolean arbitrário enviado pelo modelo).
 */
export const mcpShopCartQuote = pgTable(
  "mcp_shop_cart_quote",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: "cascade" }),
    clientName: text("client_name").notNull(),
    contextType: text("context_type").$type<McpCharacterContextType>().notNull(),
    characterId: text("character_id").notNull(),
    characterName: text("character_name").notNull(),
    campaignId: text("campaign_id").references(() => gmCampaign.id, {
      onDelete: "cascade",
    }),
    targetOwnerUserId: text("target_owner_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    actorRole: text("actor_role").$type<"owner" | "gm">().notNull(),
    expectedRevision: integer("expected_revision").notNull(),
    expectedShopRevision: integer("expected_shop_revision").notNull(),
    previewHash: text("preview_hash").notNull(),
    policySnapshotHash: text("policy_snapshot_hash").notNull(),
    maxBudgetCp: integer("max_budget_cp"),
    onSlotConflict: text("on_slot_conflict")
      .$type<"displace_to_bag" | "fail">()
      .notNull()
      .default("displace_to_bag"),
    operationsJson: jsonb("operations_json")
      .$type<Array<Record<string, unknown>>>()
      .notNull(),
    summaryJson: jsonb("summary_json").$type<Record<string, unknown>>().notNull(),
    status: text("status")
      .$type<McpShopCartQuoteStatus>()
      .notNull()
      .default("pending_approval"),
    approvedByUserId: text("approved_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    approvedAt: time("approved_at"),
    rejectedAt: time("rejected_at"),
    executedAt: time("executed_at"),
    executedByIdempotencyKey: text("executed_by_idempotency_key"),
    executionReceiptJson: jsonb("execution_receipt_json").$type<Record<
      string,
      unknown
    > | null>(),
    expiresAt: time("expires_at").notNull(),
    createdAt: time("created_at").defaultNow().notNull(),
    updatedAt: time("updated_at").defaultNow().notNull(),
  },
  (t) => [
    index("mcp_shop_cart_quote_user_status_idx").on(t.userId, t.status, t.expiresAt),
    index("mcp_shop_cart_quote_target_idx").on(t.contextType, t.characterId, t.status),
    index("mcp_shop_cart_quote_expires_idx").on(t.expiresAt),
  ],
);

/**
 * Recibos de idempotência para operações econômicas MCP (suporta tanto `global` quanto `gm_hero`).
 */
export const mcpShopIdempotency = pgTable(
  "mcp_shop_idempotency",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    clientId: text("client_id").notNull(),
    contextType: text("context_type").$type<McpCharacterContextType>().notNull(),
    characterId: text("character_id").notNull(),
    campaignKey: text("campaign_key").notNull(),
    operation: text("operation").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    payloadHash: text("payload_hash").notNull(),
    quoteId: text("quote_id"),
    responseJson: jsonb("response_json").$type<Record<string, unknown>>().notNull(),
    createdAt: time("created_at").defaultNow().notNull(),
    expiresAt: time("expires_at").notNull(),
  },
  (t) => [
    unique("mcp_shop_idempotency_unique").on(
      t.userId,
      t.clientId,
      t.contextType,
      t.characterId,
      t.campaignKey,
      t.operation,
      t.idempotencyKey,
    ),
    index("mcp_shop_idempotency_expires_idx").on(t.expiresAt),
  ],
);

// =========================================================================
// Grimório & Preparação de Magias via MCP — Permissão GM, Cotações e Idempotência
// =========================================================================

export type McpGrimoireQuoteStatus =
  | "pending_approval"
  | "approved"
  | "executed"
  | "rejected"
  | "expired"
  | "stale";

/**
 * Permissão explícita e revogável concedida pelo DONO de um `gm_hero` ao Mestre ativo da campanha
 * para consultar e/ou organizar o grimório daquela ficha específica via MCP.
 * 100% separada de permissão de loja (`gm_hero_shop_permission`) e de combate (`gm_pc_control_lease`).
 */
export const gmHeroGrimoirePermission = pgTable(
  "gm_hero_grimoire_permission",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references(() => gmCampaign.id, { onDelete: "cascade" }),
    heroId: text("hero_id")
      .notNull()
      .references(() => gmHero.id, { onDelete: "cascade" }),
    ownerUserId: text("owner_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    allowRead: boolean("allow_read").notNull().default(true),
    allowWrite: boolean("allow_write").notNull().default(false),
    expiresAt: time("expires_at").notNull(),
    revokedAt: time("revoked_at"),
    createdAt: time("created_at").defaultNow().notNull(),
    updatedAt: time("updated_at").defaultNow().notNull(),
  },
  (t) => [
    index("gm_hero_grimoire_perm_campaign_hero_idx").on(
      t.campaignId,
      t.heroId,
      t.revokedAt,
    ),
    index("gm_hero_grimoire_perm_owner_idx").on(t.ownerUserId, t.revokedAt),
  ],
);

/**
 * Cotação/prévia de lote de grimório + aprovação verificável pelo usuário autenticado no DVinte.
 * Criar uma prévia NUNCA altera a ficha, itens, vitals, relógio ou combate; execução exige
 * `status = 'approved'` gravado via sessão web autenticada (nunca boolean arbitrário do modelo).
 */
export const mcpGrimoireQuote = pgTable(
  "mcp_grimoire_quote",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: "cascade" }),
    clientName: text("client_name").notNull(),
    contextType: text("context_type").$type<McpCharacterContextType>().notNull(),
    characterId: text("character_id").notNull(),
    characterName: text("character_name").notNull(),
    campaignId: text("campaign_id").references(() => gmCampaign.id, {
      onDelete: "cascade",
    }),
    /** Preenchidos exclusivamente em cotações do ritual Anyspell na Mesa GM (A2, +900s). */
    sessionId: text("session_id").references(() => gmSession.id, {
      onDelete: "cascade",
    }),
    expectedSessionRevision: integer("expected_session_revision"),
    expectedClockSeconds: integer("expected_clock_seconds"),
    requiresGmTimeApproval: boolean("requires_gm_time_approval").notNull().default(false),
    gmTimeApprovedByUserId: text("gm_time_approved_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    gmTimeApprovedAt: time("gm_time_approved_at"),
    targetOwnerUserId: text("target_owner_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    actorRole: text("actor_role").$type<"owner" | "gm">().notNull(),
    expectedRevision: integer("expected_revision").notNull(),
    expectedGrimoireRevision: integer("expected_grimoire_revision").notNull(),
    stateFingerprint: text("state_fingerprint").notNull(),
    previewHash: text("preview_hash").notNull(),
    policySnapshotHash: text("policy_snapshot_hash").notNull(),
    operationsJson: jsonb("operations_json")
      .$type<Array<Record<string, unknown>>>()
      .notNull(),
    summaryJson: jsonb("summary_json").$type<Record<string, unknown>>().notNull(),
    status: text("status")
      .$type<McpGrimoireQuoteStatus>()
      .notNull()
      .default("pending_approval"),
    approvedByUserId: text("approved_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    approvedAt: time("approved_at"),
    rejectedAt: time("rejected_at"),
    executedAt: time("executed_at"),
    executedByIdempotencyKey: text("executed_by_idempotency_key"),
    executionReceiptJson: jsonb("execution_receipt_json").$type<Record<
      string,
      unknown
    > | null>(),
    expiresAt: time("expires_at").notNull(),
    createdAt: time("created_at").defaultNow().notNull(),
    updatedAt: time("updated_at").defaultNow().notNull(),
  },
  (t) => [
    index("mcp_grimoire_quote_user_status_idx").on(t.userId, t.status, t.expiresAt),
    index("mcp_grimoire_quote_target_idx").on(t.contextType, t.characterId, t.status),
    index("mcp_grimoire_quote_expires_idx").on(t.expiresAt),
    index("mcp_grimoire_quote_gm_time_idx").on(
      t.campaignId,
      t.status,
      t.requiresGmTimeApproval,
      t.expiresAt,
    ),
  ],
);

/**
 * Recibos de idempotência para operações de grimório MCP (suporta `global` e `gm_hero`).
 */
export const mcpGrimoireIdempotency = pgTable(
  "mcp_grimoire_idempotency",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    clientId: text("client_id").notNull(),
    contextType: text("context_type").$type<McpCharacterContextType>().notNull(),
    characterId: text("character_id").notNull(),
    campaignKey: text("campaign_key").notNull(),
    operation: text("operation").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    payloadHash: text("payload_hash").notNull(),
    quoteId: text("quote_id"),
    responseJson: jsonb("response_json").$type<Record<string, unknown>>().notNull(),
    createdAt: time("created_at").defaultNow().notNull(),
    expiresAt: time("expires_at").notNull(),
  },
  (t) => [
    unique("mcp_grimoire_idempotency_unique").on(
      t.userId,
      t.clientId,
      t.contextType,
      t.characterId,
      t.campaignKey,
      t.operation,
      t.idempotencyKey,
    ),
    index("mcp_grimoire_idempotency_expires_idx").on(t.expiresAt),
  ],
);
