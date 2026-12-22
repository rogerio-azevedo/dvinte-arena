import { sql } from "drizzle-orm";
import {
  boolean,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import type { CharacterBuild } from "@/lib/rules/types";
import type { CampaignSnapshot } from "@/lib/server/campaign/rules";
import { user } from "./auth";

const time = (name: string) => timestamp(name, { withTimezone: true });
const account = (name: string) =>
  text(name)
    .notNull()
    .references(() => user.id);

export const campaign = pgTable(
  "campaign",
  {
    id: text("id").primaryKey(),
    title: text("title"),
    ownerId: account("owner_id"),
    creationKey: text("creation_key").notNull(),
    revision: integer("revision").notNull(),
    snapshot: jsonb("snapshot").$type<CampaignSnapshot>().notNull(),
    createdAt: time("created_at").defaultNow().notNull(),
    updatedAt: time("updated_at").defaultNow().notNull(),
  },
  (t) => [unique().on(t.ownerId, t.creationKey)],
);

const campaignId = () =>
  text("campaign_id")
    .notNull()
    .references(() => campaign.id);

export const campaignMember = pgTable(
  "campaign_member",
  {
    campaignId: campaignId(),
    userId: account("user_id"),
    alias: text("alias"),
    requestId: text("request_id"),
    lastSeenAt: time("last_seen_at"),
    classId: text("class_id"),
    cohost: boolean("cohost").notNull().default(false),
    inviteId: text("invite_id").unique(),
    expiresAt: time("expires_at"),
    acceptedAt: time("accepted_at"),
    hero: jsonb("hero").$type<CharacterBuild>(),
  },
  (t) => [primaryKey({ columns: [t.campaignId, t.userId] })],
);

export const campaignSession = pgTable(
  "campaign_session",
  {
    id: text("id").primaryKey(),
    campaignId: campaignId(),
    openedBy: account("opened_by"),
    openedAt: time("opened_at").defaultNow().notNull(),
    closedAt: time("closed_at"),
    turnSince: time("turn_since"),
    participants: jsonb("participants").$type<string[]>().notNull(),
  },
  (t) => [
    uniqueIndex("campaign_one_open_session")
      .on(t.campaignId)
      .where(sql`${t.closedAt} is null`),
  ],
);

export const campaignEvent = pgTable(
  "campaign_event",
  {
    campaignId: campaignId(),
    revision: integer("revision").notNull(),
    actorId: account("actor_id"),
    sessionId: text("session_id").references(() => campaignSession.id),
    requestKey: text("request_key").notNull(),
    command: jsonb("command").$type<Record<string, unknown>>().notNull(),
    createdAt: time("created_at").defaultNow().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.campaignId, t.revision] }),
    unique().on(t.campaignId, t.actorId, t.requestKey),
  ],
);

export const campaignReward = pgTable(
  "campaign_reward",
  {
    campaignId: campaignId(),
    encounterId: text("encounter_id").notNull(),
    heroId: text("hero_id").notNull(),
    userId: account("user_id"),
    xp: integer("xp").notNull(),
    loot: jsonb("loot").$type<string[]>().notNull(),
    grantedAt: time("granted_at").defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.campaignId, t.encounterId, t.heroId] })],
);
