import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { user } from "./auth";
import { gmCampaignRoster } from "./gm-campaign-organizer";
import { gmCampaign, gmHero } from "./gm-campaigns";

const time = (name: string) => timestamp(name, { withTimezone: true });

export type GmHeroBindingInviteStatus = "pending" | "accepted" | "revoked" | "expired";
export type GmHeroBindingArtifactsPolicy = "block" | "return_to_vault" | "keep_archived";
export type GmHeroBindingAuditAction =
  | "gm_bind_roster"
  | "invite_accept_bind"
  | "gm_unlink_hero"
  | "invite_created"
  | "invite_revoked";

/**
 * Convite direcionado de vinculação de ficha pré-cadastrada a um membro já ativo da campanha (Fatia B).
 * Separado de `gm_invite` (convite de entrada genérico): nunca consome usos de `gm_invite`,
 * nunca insere `gm_member`, nunca eleva papel e armazena exclusivamente digest SHA-256 do token.
 */
export const gmHeroBindingInvite = pgTable(
  "gm_hero_binding_invite",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references(() => gmCampaign.id, { onDelete: "cascade" }),
    tokenDigest: text("token_digest").notNull().unique(),
    intendedUserId: text("intended_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    rosterId: text("roster_id")
      .notNull()
      .references(() => gmCampaignRoster.id, { onDelete: "cascade" }),
    expectedRosterRevision: integer("expected_roster_revision").notNull(),
    expectedActiveHeroId: text("expected_active_hero_id").references(() => gmHero.id, {
      onDelete: "set null",
    }),
    expectedActiveHeroRevision: integer("expected_active_hero_revision"),
    preservePreviousHeroAsRoster: boolean("preserve_previous_hero_as_roster")
      .notNull()
      .default(true),
    previousHeroArtifactsPolicy: text("previous_hero_artifacts_policy")
      .$type<GmHeroBindingArtifactsPolicy>()
      .notNull()
      .default("block"),
    createdByGmUserId: text("created_by_gm_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    status: text("status")
      .$type<GmHeroBindingInviteStatus>()
      .notNull()
      .default("pending"),
    expiresAt: time("expires_at").notNull(),
    revokedAt: time("revoked_at"),
    revokedByUserId: text("revoked_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    acceptedAt: time("accepted_at"),
    acceptedByUserId: text("accepted_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    resultingHeroId: text("resulting_hero_id").references(() => gmHero.id, {
      onDelete: "set null",
    }),
    auditId: text("audit_id"),
    idempotencyKey: text("idempotency_key"),
    createdAt: time("created_at").defaultNow().notNull(),
    updatedAt: time("updated_at").defaultNow().notNull(),
  },
  (t) => [
    index("gm_hero_binding_invite_campaign_idx").on(t.campaignId, t.status),
    index("gm_hero_binding_invite_target_idx").on(t.campaignId, t.intendedUserId, t.status),
    index("gm_hero_binding_invite_roster_idx").on(t.campaignId, t.rosterId, t.status),
    index("gm_hero_binding_invite_expires_idx").on(t.expiresAt),
    uniqueIndex("gm_hero_binding_invite_create_idem_uidx")
      .on(t.campaignId, t.createdByGmUserId, t.idempotencyKey)
      .where(sql`${t.idempotencyKey} IS NOT NULL`),
    check(
      "gm_hero_binding_invite_status_check",
      sql`${t.status} IN ('pending', 'accepted', 'revoked', 'expired')`,
    ),
    check(
      "gm_hero_binding_invite_artifacts_policy_check",
      sql`${t.previousHeroArtifactsPolicy} IN ('block', 'return_to_vault', 'keep_archived')`,
    ),
  ],
);

/**
 * Trilha auditável imutável e recibo de idempotência para operações de vínculo, desvínculo e
 * convite direcionado de herói por campanha.
 */
export const gmHeroBindingAudit = pgTable(
  "gm_hero_binding_audit",
  {
    id: text("id").primaryKey(),
    campaignId: text("campaign_id")
      .notNull()
      .references(() => gmCampaign.id, { onDelete: "cascade" }),
    action: text("action").$type<GmHeroBindingAuditAction>().notNull(),
    actorUserId: text("actor_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    issuedByGmUserId: text("issued_by_gm_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    targetUserId: text("target_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    sourceRosterId: text("source_roster_id").references(() => gmCampaignRoster.id, {
      onDelete: "set null",
    }),
    sourceRosterRevision: integer("source_roster_revision"),
    previousHeroId: text("previous_hero_id").references(() => gmHero.id, {
      onDelete: "set null",
    }),
    previousHeroRevision: integer("previous_hero_revision"),
    previousHeroName: text("previous_hero_name"),
    newHeroId: text("new_hero_id").references(() => gmHero.id, {
      onDelete: "set null",
    }),
    newHeroName: text("new_hero_name"),
    preservedRosterId: text("preserved_roster_id").references(() => gmCampaignRoster.id, {
      onDelete: "set null",
    }),
    inviteId: text("invite_id").references(() => gmHeroBindingInvite.id, {
      onDelete: "set null",
    }),
    idempotencyKey: text("idempotency_key"),
    payloadHash: text("payload_hash"),
    receipt: jsonb("receipt").$type<Record<string, unknown>>().notNull(),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: time("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("gm_hero_binding_audit_campaign_idx").on(t.campaignId, t.createdAt),
    index("gm_hero_binding_audit_target_idx").on(t.campaignId, t.targetUserId, t.createdAt),
    uniqueIndex("gm_hero_binding_audit_idem_uidx")
      .on(t.campaignId, t.actorUserId, t.action, t.idempotencyKey)
      .where(sql`${t.idempotencyKey} IS NOT NULL`),
    check(
      "gm_hero_binding_audit_action_check",
      sql`${t.action} IN ('gm_bind_roster', 'invite_accept_bind', 'gm_unlink_hero', 'invite_created', 'invite_revoked')`,
    ),
  ],
);
