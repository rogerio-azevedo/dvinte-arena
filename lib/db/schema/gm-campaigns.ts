import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import type {
  GmMemberAbsencePreference,
  GmPcActionKind,
  GmPcLeaseController,
  GmPcLeaseGrantOrigin,
  GmPcLeaseScopeKind,
  GmPcLeaseStatus,
  GmPcResourceKind,
  GmPcResourcePermissions,
  GmPcTacticalPosture,
} from "@/lib/game/gm-campaign/pc-control";
import type {
  GmSessionCoverageController,
  GmSessionParticipationMode,
} from "@/lib/game/gm-campaign/session-participation";
import type {
  PeerDelegationInviteResolutionReason,
  PeerDelegationInviteStatus,
  PeerDelegationScopeKind,
  PeerDelegationTerminationReason,
} from "@/lib/game/gm-campaign/peer-delegation";
import type {
  GmCampaignSettings,
  GmCampaignStatus,
  GmCreatureKind,
  GmCreatureSpec,
  GmEncounterDraft,
  GmEncounterRevisionData,
  GmEncounterRunData,
  GmEventKind,
  GmEventVisibility,
  GmMemberRole,
  GmSessionPhase,
  GmSessionSceneState,
} from "@/lib/game/gm-campaign/types";
import type { CharacterBuild, HeroVitals, Team } from "@/lib/rules/types";
import { user } from "./auth";

const time = (name: string) => timestamp(name, { withTimezone: true });
const account = (name: string) =>
  text(name)
    .notNull()
    .references(() => user.id);

export const gmCampaign = pgTable(
  "gm_campaign",
  {
    id: text("id").primaryKey(),
    ownerId: account("owner_id"),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    privateNotes: text("private_notes"),
    status: text("status").$type<GmCampaignStatus>().notNull().default("draft"),
    settings: jsonb("settings").$type<GmCampaignSettings>().notNull(),
    creationKey: text("creation_key"),
    revision: integer("revision").notNull().default(1),
    createdAt: time("created_at").defaultNow().notNull(),
    updatedAt: time("updated_at").defaultNow().notNull(),
  },
  (t) => [
    unique("gm_campaign_owner_creation_key").on(t.ownerId, t.creationKey),
    index("gm_campaign_owner_idx").on(t.ownerId),
  ],
);

const gmCampaignRef = () =>
  text("campaign_id")
    .notNull()
    .references(() => gmCampaign.id);

export const gmMember = pgTable(
  "gm_member",
  {
    campaignId: gmCampaignRef(),
    userId: account("user_id"),
    role: text("role").$type<GmMemberRole>().notNull(),
    status: text("status").$type<"active" | "revoked">().notNull().default("active"),
    alias: text("alias").notNull(),
    lastSeenAt: time("last_seen_at"),
    absencePreference: jsonb("absence_preference").$type<GmMemberAbsencePreference | null>(),
    joinedAt: time("joined_at").defaultNow().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.campaignId, t.userId] }),
    index("gm_member_user_idx").on(t.userId),
  ],
);

export const gmInvite = pgTable(
  "gm_invite",
  {
    id: text("id").primaryKey(),
    campaignId: gmCampaignRef(),
    tokenDigest: text("token_digest").notNull().unique(),
    createdBy: account("created_by"),
    maxUses: integer("max_uses").notNull().default(6),
    usesCount: integer("uses_count").notNull().default(0),
    expiresAt: time("expires_at").notNull(),
    revokedAt: time("revoked_at"),
    createdAt: time("created_at").defaultNow().notNull(),
  },
  (t) => [index("gm_invite_campaign_idx").on(t.campaignId)],
);

export const gmHero = pgTable(
  "gm_hero",
  {
    id: text("id").primaryKey(),
    campaignId: gmCampaignRef(),
    ownerId: account("owner_id"),
    sourceCharacterId: text("source_character_id"),
    sourceRosterId: text("source_roster_id"),
    status: text("status").$type<"active" | "archived">().notNull().default("active"),
    revision: integer("revision").notNull().default(1),
    name: text("name").notNull(),
    classId: text("class_id").notNull(),
    level: integer("level").notNull(),
    build: jsonb("build").$type<CharacterBuild>().notNull(),
    vitals: jsonb("vitals").$type<HeroVitals>().notNull(),
    archivedAt: time("archived_at"),
    archivedReason: text("archived_reason"),
    archivedByUserId: text("archived_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    supersededByHeroId: text("superseded_by_hero_id"),
    preservedRosterId: text("preserved_roster_id"),
    /** Experimental B2b guard pointer. App has no acquisition ingress yet. */
    wizardDowntimeHoldId: text("wizard_downtime_hold_id"),
    createdAt: time("created_at").defaultNow().notNull(),
    updatedAt: time("updated_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("gm_hero_active_campaign_owner_uidx")
      .on(t.campaignId, t.ownerId)
      .where(sql`${t.status} = 'active' AND ${t.archivedAt} IS NULL`),
    index("gm_hero_campaign_idx").on(t.campaignId),
    index("gm_hero_campaign_owner_status_idx").on(t.campaignId, t.ownerId, t.status),
    check(
      "gm_hero_status_archived_check",
      sql`(${t.status} = 'active' AND ${t.archivedAt} IS NULL) OR (${t.status} = 'archived' AND ${t.archivedAt} IS NOT NULL)`,
    ),
  ],
);

export const gmCreature = pgTable(
  "gm_creature",
  {
    id: text("id").primaryKey(),
    campaignId: gmCampaignRef(),
    name: text("name").notNull(),
    kind: text("kind").$type<GmCreatureKind>().notNull(),
    teamDefault: text("team_default").$type<Team>().notNull().default("monsters"),
    spec: jsonb("spec").$type<GmCreatureSpec>().notNull(),
    revision: integer("revision").notNull().default(1),
    createdAt: time("created_at").defaultNow().notNull(),
    updatedAt: time("updated_at").defaultNow().notNull(),
  },
  (t) => [index("gm_creature_campaign_idx").on(t.campaignId)],
);

export const gmEncounter = pgTable(
  "gm_encounter",
  {
    id: text("id").primaryKey(),
    campaignId: gmCampaignRef(),
    title: text("title").notNull(),
    draft: jsonb("draft").$type<GmEncounterDraft>().notNull(),
    draftRevision: integer("draft_revision").notNull().default(1),
    latestRevisionId: text("latest_revision_id"),
    latestRevisionNumber: integer("latest_revision_number").notNull().default(0),
    createdAt: time("created_at").defaultNow().notNull(),
    updatedAt: time("updated_at").defaultNow().notNull(),
  },
  (t) => [index("gm_encounter_campaign_idx").on(t.campaignId)],
);

export const gmEncounterRevision = pgTable(
  "gm_encounter_revision",
  {
    id: text("id").primaryKey(),
    campaignId: gmCampaignRef(),
    encounterId: text("encounter_id")
      .notNull()
      .references(() => gmEncounter.id),
    revisionNumber: integer("revision_number").notNull(),
    data: jsonb("data").$type<GmEncounterRevisionData>().notNull(),
    publishedAt: time("published_at").defaultNow().notNull(),
  },
  (t) => [
    unique("gm_encounter_rev_unique").on(t.encounterId, t.revisionNumber),
    index("gm_encounter_rev_campaign_idx").on(t.campaignId),
  ],
);

export const gmSession = pgTable(
  "gm_session",
  {
    id: text("id").primaryKey(),
    campaignId: gmCampaignRef(),
    openedBy: account("opened_by"),
    title: text("title").notNull(),
    phase: text("phase").$type<GmSessionPhase>().notNull().default("scene"),
    revision: integer("revision").notNull().default(1),
    scene: jsonb("scene").$type<GmSessionSceneState>().notNull(),
    activeRunId: text("active_run_id"),
    pausedReason: text("paused_reason"),
    openedAt: time("opened_at").defaultNow().notNull(),
    updatedAt: time("updated_at").defaultNow().notNull(),
    closedAt: time("closed_at"),
  },
  (t) => [index("gm_session_campaign_idx").on(t.campaignId)],
);

export const gmEncounterRun = pgTable(
  "gm_encounter_run",
  {
    id: text("id").primaryKey(),
    campaignId: gmCampaignRef(),
    sessionId: text("session_id")
      .notNull()
      .references(() => gmSession.id),
    encounterId: text("encounter_id")
      .notNull()
      .references(() => gmEncounter.id),
    revisionId: text("revision_id")
      .notNull()
      .references(() => gmEncounterRevision.id),
    status: text("status").$type<"active" | "paused" | "finished">().notNull().default("active"),
    data: jsonb("data").$type<GmEncounterRunData>().notNull(),
    createdAt: time("created_at").defaultNow().notNull(),
    updatedAt: time("updated_at").defaultNow().notNull(),
  },
  (t) => [index("gm_encounter_run_session_idx").on(t.sessionId)],
);

export const gmCommand = pgTable(
  "gm_command",
  {
    id: text("id").primaryKey(),
    campaignId: gmCampaignRef(),
    sessionId: text("session_id")
      .notNull()
      .references(() => gmSession.id),
    actorId: account("actor_id"),
    idempotencyKey: text("idempotency_key").notNull(),
    payloadHash: text("payload_hash").notNull(),
    resultingRevision: integer("resulting_revision").notNull(),
    receipt: jsonb("receipt").$type<Record<string, unknown>>().notNull(),
    createdAt: time("created_at").defaultNow().notNull(),
  },
  (t) => [
    unique("gm_command_idempotency").on(t.sessionId, t.actorId, t.idempotencyKey),
    index("gm_command_session_idx").on(t.sessionId),
  ],
);

export const gmEvent = pgTable(
  "gm_event",
  {
    id: text("id").primaryKey(),
    campaignId: gmCampaignRef(),
    sessionId: text("session_id")
      .notNull()
      .references(() => gmSession.id),
    seq: integer("seq").notNull(),
    visibility: text("visibility").$type<GmEventVisibility>().notNull().default("public"),
    audienceUserIds: jsonb("audience_user_ids").$type<string[] | null>(),
    kind: text("kind").$type<GmEventKind>().notNull(),
    actorUserId: text("actor_user_id"),
    summary: text("summary").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown> | null>(),
    createdAt: time("created_at").defaultNow().notNull(),
  },
  (t) => [
    unique("gm_event_session_seq").on(t.sessionId, t.seq),
    index("gm_event_session_idx").on(t.sessionId),
  ],
);

/**
 * Presença autenticada por sessão e por aba/dispositivo na Mesa da Campanha.
 * Armazena apenas o mínimo necessário para distinguir Online / Ausente / Indeterminado
 * e agregar múltiplas abas do mesmo jogador (sem IP, e-mail ou telemetria extra).
 */
export const gmSessionPresence = pgTable(
  "gm_session_presence",
  {
    sessionId: text("session_id")
      .notNull()
      .references(() => gmSession.id, { onDelete: "cascade" }),
    campaignId: text("campaign_id")
      .notNull()
      .references(() => gmCampaign.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    clientTabId: text("client_tab_id").notNull(),
    authSessionId: text("auth_session_id").notNull(),
    visibilityState: text("visibility_state")
      .$type<"visible" | "hidden">()
      .notNull()
      .default("visible"),
    lastHeartbeatAt: time("last_heartbeat_at").defaultNow().notNull(),
    disconnectedAt: time("disconnected_at"),
    createdAt: time("created_at").defaultNow().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.sessionId, t.userId, t.clientTabId] }),
    index("gm_session_presence_session_user_idx").on(
      t.sessionId,
      t.userId,
      t.lastHeartbeatAt,
    ),
    index("gm_session_presence_heartbeat_idx").on(t.lastHeartbeatAt),
  ],
);

/**
 * Concessão temporária (lease) de controle tático de um PC cujo jogador está comprovadamente ausente.
 * Nunca altera `gm_hero.owner_id`, nunca concede edição permanente de ficha e permite no máximo
 * 1 lease ativa por combatente no mesmo encontro (`gm_pc_control_lease_active_unique`).
 */
export const gmPcControlLease = pgTable(
  "gm_pc_control_lease",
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
    gmHeroId: text("gm_hero_id")
      .notNull()
      .references(() => gmHero.id, { onDelete: "cascade" }),
    combatantId: text("combatant_id").notNull(),
    ownerUserId: text("owner_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    grantedByGmUserId: text("granted_by_gm_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    grantedByUserId: text("granted_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    delegateUserId: text("delegate_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    grantOrigin: text("grant_origin")
      .$type<GmPcLeaseGrantOrigin>()
      .notNull()
      .default("punctual_absence"),
    controller: text("controller").$type<GmPcLeaseController>().notNull(),
    authorizedClientId: text("authorized_client_id"),
    authorizedGrantId: text("authorized_grant_id"),
    reason: text("reason").notNull(),
    policyVersion: integer("policy_version").notNull(),
    scopeKind: text("scope_kind").$type<GmPcLeaseScopeKind>().notNull(),
    allowedActionKinds: text("allowed_action_kinds")
      .array()
      .$type<GmPcActionKind[]>()
      .notNull(),
    allowedResourceKinds: text("allowed_resource_kinds")
      .array()
      .$type<GmPcResourceKind[]>()
      .notNull(),
    aiTactic: text("ai_tactic")
      .$type<GmPcTacticalPosture>()
      .notNull()
      .default("balanced"),
    startRound: integer("start_round").notNull(),
    startTurnIndex: integer("start_turn_index").notNull(),
    maxRound: integer("max_round"),
    status: text("status").$type<GmPcLeaseStatus>().notNull().default("active"),
    revocationReason: text("revocation_reason"),
    revokedByUserId: text("revoked_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    revokedAt: time("revoked_at"),
    completedAt: time("completed_at"),
    revision: integer("revision").notNull().default(1),
    createdAt: time("created_at").defaultNow().notNull(),
    updatedAt: time("updated_at").defaultNow().notNull(),
    expiresAt: time("expires_at").notNull(),
  },
  (t) => [
    uniqueIndex("gm_pc_control_lease_active_unique")
      .on(t.encounterRunId, t.combatantId)
      .where(sql`${t.status} = 'active'`),
    index("gm_pc_control_lease_session_status_idx").on(t.sessionId, t.status),
    index("gm_pc_control_lease_owner_status_idx").on(
      t.campaignId,
      t.ownerUserId,
      t.status,
    ),
    index("gm_pc_control_lease_expires_idx").on(t.expiresAt),
  ],
);

/**
 * Decisão explícita de participação por herói em uma sessão da Mesa.
 * Separada da presença instantânea (`gm_session_presence`) e das concessões por encontro
 * (`gm_pc_control_lease`), preservando `gm_hero.owner_id` e o roster da campanha intactos.
 */
export const gmSessionParticipation = pgTable(
  "gm_session_participation",
  {
    sessionId: text("session_id")
      .notNull()
      .references(() => gmSession.id, { onDelete: "cascade" }),
    campaignId: text("campaign_id")
      .notNull()
      .references(() => gmCampaign.id, { onDelete: "cascade" }),
    gmHeroId: text("gm_hero_id")
      .notNull()
      .references(() => gmHero.id, { onDelete: "cascade" }),
    ownerUserId: text("owner_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    mode: text("mode")
      .$type<GmSessionParticipationMode>()
      .notNull()
      .default("available"),
    deferredAfterRunId: text("deferred_after_run_id").references(
      () => gmEncounterRun.id,
      { onDelete: "set null" },
    ),
    coverageController: text("coverage_controller").$type<GmSessionCoverageController | null>(),
    coverageAiTactic: text("coverage_ai_tactic").$type<GmPcTacticalPosture | null>(),
    coverageAllowedResources: jsonb("coverage_allowed_resources").$type<GmPcResourcePermissions | null>(),
    coveragePolicyVersion: integer("coverage_policy_version"),
    wasEverExcluded: boolean("was_ever_excluded").notNull().default(false),
    wasEverCovered: boolean("was_ever_covered").notNull().default(false),
    reason: text("reason").notNull().default(""),
    decidedByUserId: text("decided_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    decidedAt: time("decided_at").defaultNow().notNull(),
    lateArrivalDetectedAt: time("late_arrival_detected_at"),
    lateArrivalAcknowledgedAt: time("late_arrival_acknowledged_at"),
    rejoinedAt: time("rejoined_at"),
    revision: integer("revision").notNull().default(1),
    createdAt: time("created_at").defaultNow().notNull(),
    updatedAt: time("updated_at").defaultNow().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.sessionId, t.gmHeroId] }),
    index("gm_session_participation_session_mode_idx").on(t.sessionId, t.mode),
    index("gm_session_participation_campaign_owner_idx").on(
      t.campaignId,
      t.ownerUserId,
    ),
    check(
      "gm_session_participation_mode_check",
      sql`${t.mode} IN ('available', 'absent_excluded', 'absent_covered')`,
    ),
    check(
      "gm_session_participation_coverage_check",
      sql`${t.mode} <> 'absent_covered' OR ${t.coverageController} IS NOT NULL`,
    ),
  ],
);

/**
 * Convites voluntários de delegação temporária de um personagem para um colega da mesma Mesa.
 * Separado das leases por ausência (`gm_pc_control_lease`); presença online do dono não revoga.
 */
export const gmPeerDelegationInvite = pgTable(
  "gm_peer_delegation_invite",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references(() => gmCampaign.id, { onDelete: "cascade" }),
    sessionId: text("session_id")
      .notNull()
      .references(() => gmSession.id, { onDelete: "cascade" }),
    encounterRunId: text("encounter_run_id").references(() => gmEncounterRun.id, {
      onDelete: "set null",
    }),
    gmHeroId: text("gm_hero_id")
      .notNull()
      .references(() => gmHero.id, { onDelete: "cascade" }),
    combatantId: text("combatant_id").notNull(),
    heroName: text("hero_name").notNull(),
    ownerUserId: text("owner_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    ownerAlias: text("owner_alias").notNull(),
    recipientUserId: text("recipient_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    recipientAlias: text("recipient_alias").notNull(),
    grantOrigin: text("grant_origin").notNull().default("voluntary_peer"),
    scopeKind: text("scope_kind").$type<PeerDelegationScopeKind>().notNull(),
    maxRoundsCount: integer("max_rounds_count"),
    ttlMinutes: integer("ttl_minutes").notNull(),
    allowedResources: jsonb("allowed_resources")
      .$type<GmPcResourcePermissions>()
      .notNull(),
    note: text("note"),
    status: text("status")
      .$type<PeerDelegationInviteStatus>()
      .notNull()
      .default("pending"),
    resolutionReason: text("resolution_reason").$type<PeerDelegationInviteResolutionReason | null>(),
    resolvedByUserId: text("resolved_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    acceptedLeaseId: text("accepted_lease_id"),
    revision: integer("revision").notNull().default(1),
    createdAt: time("created_at").defaultNow().notNull(),
    expiresAt: time("expires_at").notNull(),
    resolvedAt: time("resolved_at"),
    updatedAt: time("updated_at").defaultNow().notNull(),
  },
  (t) => [
    index("gm_peer_delegation_invite_session_status_idx").on(t.sessionId, t.status),
    index("gm_peer_delegation_invite_recipient_status_idx").on(
      t.campaignId,
      t.recipientUserId,
      t.status,
    ),
    index("gm_peer_delegation_invite_owner_status_idx").on(
      t.campaignId,
      t.ownerUserId,
      t.status,
    ),
    check(
      "gm_peer_delegation_invite_status_check",
      sql`${t.status} IN ('pending', 'accepted', 'declined', 'expired')`,
    ),
    check(
      "gm_peer_delegation_invite_scope_check",
      sql`${t.scopeKind} IN ('single_turn', 'max_rounds', 'until_encounter_end', 'until_reclaimed')`,
    ),
  ],
);

/**
 * Concessão ativa/histórica de delegação voluntária entre jogadores da mesma Mesa.
 * Índice único parcial impede dois colegas controlarem o mesmo herói na mesma sessão;
 * exclusividade com `gm_pc_control_lease` (ausência/copiloto) é garantida sob lock de sessão.
 */
export const gmPeerDelegationLease = pgTable(
  "gm_peer_delegation_lease",
  {
    id: text("id").primaryKey(),
    inviteId: text("invite_id")
      .notNull()
      .references(() => gmPeerDelegationInvite.id, { onDelete: "cascade" }),
    campaignId: text("campaign_id")
      .notNull()
      .references(() => gmCampaign.id, { onDelete: "cascade" }),
    sessionId: text("session_id")
      .notNull()
      .references(() => gmSession.id, { onDelete: "cascade" }),
    encounterRunId: text("encounter_run_id").references(() => gmEncounterRun.id, {
      onDelete: "set null",
    }),
    gmHeroId: text("gm_hero_id")
      .notNull()
      .references(() => gmHero.id, { onDelete: "cascade" }),
    combatantId: text("combatant_id").notNull(),
    heroName: text("hero_name").notNull(),
    grantedByUserId: text("granted_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    ownerUserId: text("owner_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    ownerAlias: text("owner_alias").notNull(),
    recipientUserId: text("recipient_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    recipientAlias: text("recipient_alias").notNull(),
    controller: text("controller").notNull().default("peer_player"),
    grantOrigin: text("grant_origin").notNull().default("voluntary_peer"),
    scopeKind: text("scope_kind").$type<PeerDelegationScopeKind>().notNull(),
    allowedResources: jsonb("allowed_resources")
      .$type<GmPcResourcePermissions>()
      .notNull(),
    allowedActionKinds: text("allowed_action_kinds")
      .array()
      .$type<GmPcActionKind[]>()
      .notNull(),
    allowedResourceKinds: text("allowed_resource_kinds")
      .array()
      .$type<GmPcResourceKind[]>()
      .notNull(),
    note: text("note"),
    startRound: integer("start_round"),
    startTurnIndex: integer("start_turn_index"),
    maxRound: integer("max_round"),
    status: text("status").$type<GmPcLeaseStatus>().notNull().default("active"),
    terminationReason: text("termination_reason").$type<PeerDelegationTerminationReason | null>(),
    terminatedByUserId: text("terminated_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    revision: integer("revision").notNull().default(1),
    createdAt: time("created_at").defaultNow().notNull(),
    expiresAt: time("expires_at").notNull(),
    revokedAt: time("revoked_at"),
    completedAt: time("completed_at"),
    updatedAt: time("updated_at").defaultNow().notNull(),
  },
  (t) => [
    uniqueIndex("gm_peer_delegation_lease_active_unique")
      .on(t.sessionId, t.gmHeroId)
      .where(sql`${t.status} = 'active'`),
    index("gm_peer_delegation_lease_session_status_idx").on(t.sessionId, t.status),
    index("gm_peer_delegation_lease_recipient_status_idx").on(
      t.campaignId,
      t.recipientUserId,
      t.status,
    ),
    index("gm_peer_delegation_lease_owner_status_idx").on(
      t.campaignId,
      t.ownerUserId,
      t.status,
    ),
    check(
      "gm_peer_delegation_lease_status_check",
      sql`${t.status} IN ('active', 'completed', 'revoked', 'expired')`,
    ),
    check(
      "gm_peer_delegation_lease_scope_check",
      sql`${t.scopeKind} IN ('single_turn', 'max_rounds', 'until_encounter_end', 'until_reclaimed')`,
    ),
  ],
);

/**
 * Idempotência dedicada às mutações da delegação voluntária entre colegas
 * (convite, aceite/recusa, revogação/retomada, ação delegada e rolagem).
 */
export const gmPeerDelegationIdempotency = pgTable(
  "gm_peer_delegation_idempotency",
  {
    sessionId: text("session_id")
      .notNull()
      .references(() => gmSession.id, { onDelete: "cascade" }),
    actorId: text("actor_id").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    payloadHash: text("payload_hash").notNull(),
    resultingRevision: integer("resulting_revision").notNull(),
    receipt: jsonb("receipt").$type<Record<string, unknown>>().notNull(),
    createdAt: time("created_at").defaultNow().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.sessionId, t.actorId, t.idempotencyKey] }),
    index("gm_peer_delegation_idempotency_created_idx").on(t.createdAt),
  ],
);
