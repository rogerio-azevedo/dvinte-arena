import { z } from "zod";
import type { PrestigeAlignmentConflict } from "@/lib/game/alignment";
import {
  gmGrantPrestigeAlignmentExceptionBaseSchema,
  gmRevokePrestigeAlignmentExceptionBaseSchema,
  type GmPrestigeAlignmentExceptionSummary,
} from "./prestige-alignment-exception";
import type {
  GmHeroBindingArtifactsPolicy,
  GmHeroBindingAuditAction,
  GmHeroBindingInviteStatus,
} from "@/lib/db/schema/gm-hero-binding";

export type {
  GmHeroBindingArtifactsPolicy,
  GmHeroBindingAuditAction,
  GmHeroBindingInviteStatus,
};

const idempotencyKeySchema = z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/);

export const previousHeroArtifactsPolicySchema = z.enum([
  "block",
  "return_to_vault",
  "keep_archived",
]);

export const gmHeroBindingPreviewInputSchema = z.object({
  action: z.literal("preview"),
  targetUserId: z.string().trim().min(1).max(120),
  rosterId: z.uuid(),
});

export const gmHeroBindRosterInputSchema = z.object({
  action: z.literal("bind"),
  targetUserId: z.string().trim().min(1).max(120),
  rosterId: z.uuid(),
  expectedRosterRevision: z.number().int().min(1),
  expectedActiveHeroId: z.uuid().nullable(),
  expectedActiveHeroRevision: z.number().int().min(1).nullable().optional(),
  preservePreviousHeroAsRoster: z.boolean().default(true),
  previousHeroArtifactsPolicy: previousHeroArtifactsPolicySchema.default("block"),
  confirmReplacement: z.literal(true),
  reason: z.string().trim().max(240).optional(),
  idempotencyKey: idempotencyKeySchema,
});

export const gmHeroUnlinkInputSchema = z.object({
  action: z.literal("unlink"),
  targetUserId: z.string().trim().min(1).max(120),
  expectedActiveHeroId: z.uuid(),
  expectedActiveHeroRevision: z.number().int().min(1),
  preserveAsRoster: z.boolean().default(true),
  previousHeroArtifactsPolicy: previousHeroArtifactsPolicySchema.default("block"),
  confirmUnlink: z.literal(true),
  reason: z.string().trim().max(240).optional(),
  idempotencyKey: idempotencyKeySchema,
});

export const gmHeroRepairOrphanedRunsInputSchema = z.object({
  action: z.literal("repair_orphaned_runs"),
  reason: z.string().trim().max(240).optional(),
  idempotencyKey: idempotencyKeySchema,
});

export const gmHeroGrantAlignmentExceptionInputSchema =
  gmGrantPrestigeAlignmentExceptionBaseSchema.extend({
    action: z.literal("grant_alignment_exception"),
  });

export const gmHeroRevokeAlignmentExceptionInputSchema =
  gmRevokePrestigeAlignmentExceptionBaseSchema.extend({
    action: z.literal("revoke_alignment_exception"),
  });

export const gmHeroBindingActionSchema = z.discriminatedUnion("action", [
  gmHeroBindingPreviewInputSchema,
  gmHeroBindRosterInputSchema,
  gmHeroUnlinkInputSchema,
  gmHeroRepairOrphanedRunsInputSchema,
  gmHeroGrantAlignmentExceptionInputSchema,
  gmHeroRevokeAlignmentExceptionInputSchema,
]);

export const gmHeroBindingInviteCreateSchema = z.object({
  targetUserId: z.string().trim().min(1).max(120),
  rosterId: z.uuid(),
  expectedRosterRevision: z.number().int().min(1),
  expectedActiveHeroId: z.uuid().nullable(),
  expectedActiveHeroRevision: z.number().int().min(1).nullable().optional(),
  preservePreviousHeroAsRoster: z.boolean().default(true),
  previousHeroArtifactsPolicy: previousHeroArtifactsPolicySchema.default("block"),
  expiresInHours: z.number().int().min(1).max(168).default(72),
  idempotencyKey: idempotencyKeySchema.optional(),
});

export const gmHeroBindingInviteRevokeSchema = z.object({
  inviteId: z.uuid(),
});

export const gmHeroBindingInviteAcceptSchema = z.object({
  expectedRosterRevision: z.number().int().min(1),
  expectedActiveHeroId: z.uuid().nullable(),
  confirmAccept: z.literal(true),
  idempotencyKey: idempotencyKeySchema,
});

export interface HeroBindingArtifactRef {
  instanceId: string;
  name: string;
  equipState: string;
}

export interface HeroBindingPreviewHeroSummary {
  id: string;
  name: string;
  raceId: string;
  classId: string;
  classSummary: string;
  level: number;
  currentHp: number;
  maxHp: number;
  xp: number;
  goldCp: number;
  revision: number;
  sourceCharacterId: string | null;
  sourceRosterId: string | null;
  heldArtifacts: HeroBindingArtifactRef[];
}

export interface HeroBindingPreviewRosterSummary {
  id: string;
  name: string;
  playerLabel: string;
  raceId: string;
  classId: string;
  classSummary: string;
  level: number;
  currentHp: number;
  maxHp: number;
  xp: number;
  goldCp: number;
  revision: number;
  originLabel: string;
  publicSummary: string;
  legacyIncomplete: boolean;
  validationErrors: string[];
  sheetHash?: string;
  prestigeAlignmentConflicts?: PrestigeAlignmentConflict[];
  nonAlignmentErrors?: string[];
  appliedAlignmentExceptions?: GmPrestigeAlignmentExceptionSummary[];
  rosterArtifacts: HeroBindingArtifactRef[];
}

export interface HeroBindingPreviewResult {
  canProceed: boolean;
  requiresArtifactDecision: boolean;
  blockers: Array<{ code: string; message: string }>;
  /** Quantidade de encontros órfãos ligados exclusivamente a sessões já encerradas (reparáveis com auditoria). */
  orphanedClosedSessionRunsCount?: number;
  member: {
    userId: string;
    alias: string;
    role: "player";
    joinedAt: string;
  };
  currentHero: HeroBindingPreviewHeroSummary | null;
  targetRoster: HeroBindingPreviewRosterSummary;
  guarantees: string[];
}

export interface HeroBindingMutationReceipt {
  ok: true;
  idempotentReplay: boolean;
  auditId: string;
  campaignId: string;
  targetUserId: string;
  newHeroId: string;
  newHeroName: string;
  sourceRosterId: string;
  previousHeroId: string | null;
  previousHeroName: string | null;
  preservedRosterId: string | null;
  migratedArtifactInstanceIds: string[];
  returnedArtifactInstanceIds: string[];
  previousHeroArtifactsPolicy: GmHeroBindingArtifactsPolicy;
}

export interface HeroUnlinkReceipt {
  ok: true;
  idempotentReplay: boolean;
  auditId: string;
  campaignId: string;
  targetUserId: string;
  unlinkedHeroId: string;
  unlinkedHeroName: string;
  preservedRosterId: string | null;
  returnedArtifactInstanceIds: string[];
  previousHeroArtifactsPolicy: GmHeroBindingArtifactsPolicy;
}

export interface HeroBindingInviteSummary {
  id: string;
  campaignId: string;
  intendedUserId: string;
  intendedAlias: string;
  rosterId: string;
  rosterName: string;
  expectedRosterRevision: number;
  expectedActiveHeroId: string | null;
  expectedActiveHeroName: string | null;
  preservePreviousHeroAsRoster: boolean;
  previousHeroArtifactsPolicy: GmHeroBindingArtifactsPolicy;
  status: GmHeroBindingInviteStatus;
  effectiveStatus: GmHeroBindingInviteStatus;
  expiresAt: string;
  revokedAt: string | null;
  acceptedAt: string | null;
  resultingHeroId: string | null;
  createdAt: string;
}

export interface HeroBindingAuditSummary {
  id: string;
  action: GmHeroBindingAuditAction;
  actorUserId: string;
  targetUserId: string;
  targetAlias: string;
  previousHeroId: string | null;
  previousHeroName: string | null;
  newHeroId: string | null;
  newHeroName: string | null;
  preservedRosterId: string | null;
  sourceRosterId: string | null;
  createdAt: string;
}

export interface ArchivedCampaignHeroSummary {
  id: string;
  ownerId: string;
  ownerAlias: string;
  name: string;
  classId: string;
  classSummary: string;
  level: number;
  archivedAt: string;
  archivedReason: string | null;
  supersededByHeroId: string | null;
  preservedRosterId: string | null;
}

export interface ArchivedRosterSummary {
  id: string;
  name: string;
  playerLabel: string;
  raceId: string;
  classId: string;
  classSummary: string;
  level: number;
  archivedAt: string;
  publicSummary: string;
}

export interface GmHeroBindingStatePayload {
  enabled: boolean;
  invites: HeroBindingInviteSummary[];
  recentAudit: HeroBindingAuditSummary[];
  archivedHeroes: ArchivedCampaignHeroSummary[];
  archivedRoster: ArchivedRosterSummary[];
  alignmentExceptions?: GmPrestigeAlignmentExceptionSummary[];
}

export type TargetedBindingInvitePreviewResponse =
  | {
      valid: false;
      reason: "unavailable" | "expired" | "revoked" | "stale" | "blocked";
      message: string;
    }
  | {
      valid: true;
      alreadyAccepted: true;
      campaignId: string;
      campaignTitle: string;
      heroId: string | null;
      heroName: string | null;
    }
  | {
      valid: true;
      alreadyAccepted: false;
      inviteId: string;
      campaignId: string;
      campaignTitle: string;
      memberAlias: string;
      expiresAt: string;
      preservePreviousHeroAsRoster: boolean;
      previousHeroArtifactsPolicy: GmHeroBindingArtifactsPolicy;
      expectedRosterRevision: number;
      expectedActiveHeroId: string | null;
      canAccept: boolean;
      blockers: Array<{ code: string; message: string }>;
      targetRoster: {
        id: string;
        name: string;
        raceId: string;
        classId: string;
        classSummary: string;
        level: number;
        currentHp: number;
        maxHp: number;
        xp: number;
        goldCp: number;
        publicSummary: string;
        originLabel: string;
        artifacts: Array<{ name: string }>;
      };
      currentHero: {
        id: string;
        name: string;
        classSummary: string;
        level: number;
        currentHp: number;
        maxHp: number;
        xp: number;
        goldCp: number;
        heldArtifactsCount: number;
      } | null;
      guarantees: string[];
    };
