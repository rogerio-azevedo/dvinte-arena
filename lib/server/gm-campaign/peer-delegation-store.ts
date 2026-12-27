import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, or } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  gmCampaign,
  gmEncounterRun,
  gmEvent,
  gmHero,
  gmMember,
  gmPcControlLease,
  gmPeerDelegationIdempotency,
  gmPeerDelegationInvite,
  gmPeerDelegationLease,
  gmSession,
  gmSessionParticipation,
} from "@/lib/db/schema";
import {
  isPeerDelegationLeaseCurrentlyValid,
  normalizePeerResourcePermissions,
  toPublicPeerDelegationInviteView,
  toPublicPeerDelegationLeaseView,
  type PeerDelegationInviteRecord,
  type PeerDelegationInviteResolutionReason,
  type PeerDelegationLeaseRecord,
  type PeerDelegationTerminationReason,
  type PublicPeerDelegationInviteView,
  type PublicPeerDelegationLeaseView,
} from "@/lib/game/gm-campaign/peer-delegation";
import type { GmPcControlLeaseRecord } from "@/lib/game/gm-campaign/pc-control";
import type { GmEventEntry } from "@/lib/game/gm-campaign/types";
import { GmCampaignError } from "./errors";
import {
  isGmPeerDelegationEnabled,
  PeerDelegationService,
  type PeerDelegationHeroState,
  type PeerDelegationIdempotencyRecord,
  type PeerDelegationMemberState,
  type PeerDelegationRepository,
  type PeerDelegationSessionState,
  type PeerDelegationTx,
} from "./peer-delegation-service";

function mapAbsenceLeaseRow(
  row: typeof gmPcControlLease.$inferSelect,
): GmPcControlLeaseRecord {
  return {
    id: row.id,
    campaignId: row.campaignId,
    sessionId: row.sessionId,
    encounterRunId: row.encounterRunId,
    gmHeroId: row.gmHeroId,
    combatantId: row.combatantId,
    ownerUserId: row.ownerUserId,
    grantedByGmUserId: row.grantedByGmUserId,
    grantedByUserId: row.grantedByUserId ?? null,
    delegateUserId: row.delegateUserId ?? null,
    grantOrigin: row.grantOrigin ?? "punctual_absence",
    controller: row.controller,
    authorizedClientId: row.authorizedClientId,
    authorizedGrantId: row.authorizedGrantId,
    reason: row.reason,
    policyVersion: row.policyVersion,
    scopeKind: row.scopeKind,
    allowedActionKinds: [...row.allowedActionKinds],
    allowedResourceKinds: [...row.allowedResourceKinds],
    aiTactic: row.aiTactic,
    startRound: row.startRound,
    startTurnIndex: row.startTurnIndex,
    maxRound: row.maxRound,
    status: row.status,
    revocationReason: row.revocationReason,
    revokedByUserId: row.revokedByUserId,
    revision: row.revision,
    createdAtMs: row.createdAt.getTime(),
    expiresAtMs: row.expiresAt.getTime(),
    revokedAtMs: row.revokedAt ? row.revokedAt.getTime() : null,
    completedAtMs: row.completedAt ? row.completedAt.getTime() : null,
  };
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

function isMissingRelationError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code =
    (err as { code?: unknown; cause?: { code?: unknown } }).code ??
    (err as { cause?: { code?: unknown } }).cause?.code;
  return code === "42P01" || code === "42703";
}

function isUniqueViolationError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code =
    (err as { code?: unknown; cause?: { code?: unknown } }).code ??
    (err as { cause?: { code?: unknown } }).cause?.code;
  return code === "23505";
}

export function rowToPeerInviteRecord(
  row: typeof gmPeerDelegationInvite.$inferSelect,
): PeerDelegationInviteRecord {
  return {
    id: row.id,
    campaignId: row.campaignId,
    sessionId: row.sessionId,
    encounterRunId: row.encounterRunId ?? null,
    gmHeroId: row.gmHeroId,
    combatantId: row.combatantId,
    heroName: row.heroName,
    ownerUserId: row.ownerUserId,
    ownerAlias: row.ownerAlias,
    recipientUserId: row.recipientUserId,
    recipientAlias: row.recipientAlias,
    grantOrigin: "voluntary_peer",
    scopeKind: row.scopeKind,
    maxRoundsCount: row.maxRoundsCount ?? null,
    ttlMinutes: row.ttlMinutes,
    allowedResources: normalizePeerResourcePermissions(row.allowedResources),
    note: row.note ?? null,
    status: row.status,
    resolutionReason: row.resolutionReason ?? null,
    resolvedByUserId: row.resolvedByUserId ?? null,
    acceptedLeaseId: row.acceptedLeaseId ?? null,
    createdAtMs: row.createdAt.getTime(),
    expiresAtMs: row.expiresAt.getTime(),
    resolvedAtMs: row.resolvedAt ? row.resolvedAt.getTime() : null,
    revision: row.revision,
  };
}

export function rowToPeerLeaseRecord(
  row: typeof gmPeerDelegationLease.$inferSelect,
): PeerDelegationLeaseRecord {
  return {
    id: row.id,
    inviteId: row.inviteId,
    campaignId: row.campaignId,
    sessionId: row.sessionId,
    encounterRunId: row.encounterRunId ?? null,
    gmHeroId: row.gmHeroId,
    combatantId: row.combatantId,
    heroName: row.heroName,
    grantedByUserId: row.grantedByUserId,
    ownerUserId: row.ownerUserId,
    ownerAlias: row.ownerAlias,
    recipientUserId: row.recipientUserId,
    recipientAlias: row.recipientAlias,
    controller: "peer_player",
    grantOrigin: "voluntary_peer",
    scopeKind: row.scopeKind,
    allowedResources: normalizePeerResourcePermissions(row.allowedResources),
    allowedActionKinds: [...row.allowedActionKinds],
    allowedResourceKinds: [...row.allowedResourceKinds],
    note: row.note ?? null,
    startRound: row.startRound ?? null,
    startTurnIndex: row.startTurnIndex ?? null,
    maxRound: row.maxRound ?? null,
    status: row.status,
    terminationReason: row.terminationReason ?? null,
    terminatedByUserId: row.terminatedByUserId ?? null,
    revision: row.revision,
    createdAtMs: row.createdAt.getTime(),
    expiresAtMs: row.expiresAt.getTime(),
    revokedAtMs: row.revokedAt ? row.revokedAt.getTime() : null,
    completedAtMs: row.completedAt ? row.completedAt.getTime() : null,
  };
}

/**
 * Implementação Drizzle/PostgreSQL do contrato `PeerDelegationRepository` com a mesma ordem
 * de locks da Mesa (`gm_session FOR UPDATE` -> `gm_encounter_run FOR UPDATE` -> leases/convites).
 */
export class DrizzlePeerDelegationRepository implements PeerDelegationRepository {
  async withSessionTransaction<T>(
    campaignId: string,
    sessionId: string,
    fn: (tx: PeerDelegationTx) => Promise<T>,
    options?: { artificialDelayBeforeExecMs?: number },
  ): Promise<T> {
    if (options?.artificialDelayBeforeExecMs && options.artificialDelayBeforeExecMs > 0) {
      await new Promise((r) => setTimeout(r, options.artificialDelayBeforeExecMs));
    }
    return db.transaction(async (pgTx) => {
      const adapter: PeerDelegationTx = {
        async getSession(cid, sid): Promise<PeerDelegationSessionState | null> {
          const [sessRow] = await pgTx
            .select()
            .from(gmSession)
            .where(and(eq(gmSession.id, sid), eq(gmSession.campaignId, cid)))
            .for("update");
          if (!sessRow) return null;
          const [campRow] = await pgTx
            .select({ settings: gmCampaign.settings })
            .from(gmCampaign)
            .where(eq(gmCampaign.id, cid));
          if (!campRow) return null;

          let encounterRun: PeerDelegationSessionState["encounterRun"] = null;
          if (sessRow.activeRunId) {
            const [runRow] = await pgTx
              .select()
              .from(gmEncounterRun)
              .where(eq(gmEncounterRun.id, sessRow.activeRunId))
              .for("update");
            if (runRow) {
              encounterRun = {
                id: runRow.id,
                status: runRow.status as "active" | "paused" | "finished",
                data: structuredClone(runRow.data),
              };
            }
          }

          return {
            id: sessRow.id,
            campaignId: sessRow.campaignId,
            phase: sessRow.phase,
            revision: sessRow.revision,
            activeRunId: sessRow.activeRunId,
            settings: campRow.settings,
            encounterRun,
          };
        },

        async bumpSessionRevision(cid, sid, nextRevision) {
          await pgTx
            .update(gmSession)
            .set({ revision: nextRevision, updatedAt: new Date() })
            .where(and(eq(gmSession.id, sid), eq(gmSession.campaignId, cid)));
        },

        async saveEncounterRunData(runId, nextData) {
          await pgTx
            .update(gmEncounterRun)
            .set({ data: nextData, updatedAt: new Date() })
            .where(eq(gmEncounterRun.id, runId));
        },

        async getMember(cid, uid): Promise<PeerDelegationMemberState | null> {
          const [row] = await pgTx
            .select()
            .from(gmMember)
            .where(and(eq(gmMember.campaignId, cid), eq(gmMember.userId, uid)));
          if (!row) return null;
          return {
            campaignId: row.campaignId,
            userId: row.userId,
            role: row.role,
            status: row.status === "active" ? "active" : "revoked",
            alias: row.alias,
          };
        },

        async listActiveMembers(cid): Promise<PeerDelegationMemberState[]> {
          const rows = await pgTx
            .select()
            .from(gmMember)
            .where(and(eq(gmMember.campaignId, cid), eq(gmMember.status, "active")));
          return rows.map((row) => ({
            campaignId: row.campaignId,
            userId: row.userId,
            role: row.role,
            status: "active",
            alias: row.alias,
          }));
        },

        async getHero(cid, hid): Promise<PeerDelegationHeroState | null> {
          const [row] = await pgTx
            .select()
            .from(gmHero)
            .where(and(eq(gmHero.campaignId, cid), eq(gmHero.id, hid)));
          if (!row || !row.ownerId) return null;
          return {
            id: row.id,
            campaignId: row.campaignId,
            ownerId: row.ownerId,
            name: row.name,
            status: row.status === "active" ? "active" : "archived",
            build: structuredClone(row.build),
          };
        },

        async listActiveHeroes(cid): Promise<PeerDelegationHeroState[]> {
          const rows = await pgTx
            .select()
            .from(gmHero)
            .where(and(eq(gmHero.campaignId, cid), eq(gmHero.status, "active")));
          return rows
            .filter((row): row is typeof row & { ownerId: string } => Boolean(row.ownerId))
            .map((row) => ({
              id: row.id,
              campaignId: row.campaignId,
              ownerId: row.ownerId,
              name: row.name,
              status: "active",
              build: structuredClone(row.build),
            }));
        },

        async listInvitesForSession(cid, sid): Promise<PeerDelegationInviteRecord[]> {
          const rows = await pgTx
            .select()
            .from(gmPeerDelegationInvite)
            .where(
              and(
                eq(gmPeerDelegationInvite.campaignId, cid),
                eq(gmPeerDelegationInvite.sessionId, sid),
              ),
            )
            .for("update");
          return rows.map(rowToPeerInviteRecord);
        },

        async getInviteById(cid, sid, iid): Promise<PeerDelegationInviteRecord | null> {
          const [row] = await pgTx
            .select()
            .from(gmPeerDelegationInvite)
            .where(
              and(
                eq(gmPeerDelegationInvite.id, iid),
                eq(gmPeerDelegationInvite.campaignId, cid),
                eq(gmPeerDelegationInvite.sessionId, sid),
              ),
            )
            .for("update");
          return row ? rowToPeerInviteRecord(row) : null;
        },

        async insertInvite(invite) {
          await pgTx.insert(gmPeerDelegationInvite).values({
            id: invite.id,
            campaignId: invite.campaignId,
            sessionId: invite.sessionId,
            encounterRunId: invite.encounterRunId,
            gmHeroId: invite.gmHeroId,
            combatantId: invite.combatantId,
            heroName: invite.heroName,
            ownerUserId: invite.ownerUserId,
            ownerAlias: invite.ownerAlias,
            recipientUserId: invite.recipientUserId,
            recipientAlias: invite.recipientAlias,
            grantOrigin: invite.grantOrigin,
            scopeKind: invite.scopeKind,
            maxRoundsCount: invite.maxRoundsCount,
            ttlMinutes: invite.ttlMinutes,
            allowedResources: invite.allowedResources,
            note: invite.note,
            status: invite.status,
            resolutionReason: invite.resolutionReason,
            resolvedByUserId: invite.resolvedByUserId,
            acceptedLeaseId: invite.acceptedLeaseId,
            revision: invite.revision,
            createdAt: new Date(invite.createdAtMs),
            expiresAt: new Date(invite.expiresAtMs),
            resolvedAt: invite.resolvedAtMs ? new Date(invite.resolvedAtMs) : null,
            updatedAt: new Date(),
          });
        },

        async updateInvite(invite) {
          await pgTx
            .update(gmPeerDelegationInvite)
            .set({
              status: invite.status,
              resolutionReason: invite.resolutionReason,
              resolvedByUserId: invite.resolvedByUserId,
              acceptedLeaseId: invite.acceptedLeaseId,
              revision: invite.revision,
              resolvedAt: invite.resolvedAtMs ? new Date(invite.resolvedAtMs) : null,
              updatedAt: new Date(),
            })
            .where(eq(gmPeerDelegationInvite.id, invite.id));
        },

        async listPeerLeasesForSession(cid, sid): Promise<PeerDelegationLeaseRecord[]> {
          const rows = await pgTx
            .select()
            .from(gmPeerDelegationLease)
            .where(
              and(
                eq(gmPeerDelegationLease.campaignId, cid),
                eq(gmPeerDelegationLease.sessionId, sid),
              ),
            )
            .for("update");
          return rows.map(rowToPeerLeaseRecord);
        },

        async getPeerLeaseById(cid, sid, lid): Promise<PeerDelegationLeaseRecord | null> {
          const [row] = await pgTx
            .select()
            .from(gmPeerDelegationLease)
            .where(
              and(
                eq(gmPeerDelegationLease.id, lid),
                eq(gmPeerDelegationLease.campaignId, cid),
                eq(gmPeerDelegationLease.sessionId, sid),
              ),
            )
            .for("update");
          return row ? rowToPeerLeaseRecord(row) : null;
        },

        async insertPeerLease(lease) {
          try {
            await pgTx.insert(gmPeerDelegationLease).values({
              id: lease.id,
              inviteId: lease.inviteId,
              campaignId: lease.campaignId,
              sessionId: lease.sessionId,
              encounterRunId: lease.encounterRunId,
              gmHeroId: lease.gmHeroId,
              combatantId: lease.combatantId,
              heroName: lease.heroName,
              grantedByUserId: lease.grantedByUserId,
              ownerUserId: lease.ownerUserId,
              ownerAlias: lease.ownerAlias,
              recipientUserId: lease.recipientUserId,
              recipientAlias: lease.recipientAlias,
              controller: lease.controller,
              grantOrigin: lease.grantOrigin,
              scopeKind: lease.scopeKind,
              allowedResources: lease.allowedResources,
              allowedActionKinds: [...lease.allowedActionKinds],
              allowedResourceKinds: [...lease.allowedResourceKinds],
              note: lease.note,
              startRound: lease.startRound,
              startTurnIndex: lease.startTurnIndex,
              maxRound: lease.maxRound,
              status: lease.status,
              terminationReason: lease.terminationReason,
              terminatedByUserId: lease.terminatedByUserId,
              revision: lease.revision,
              createdAt: new Date(lease.createdAtMs),
              expiresAt: new Date(lease.expiresAtMs),
              revokedAt: lease.revokedAtMs ? new Date(lease.revokedAtMs) : null,
              completedAt: lease.completedAtMs ? new Date(lease.completedAtMs) : null,
              updatedAt: new Date(),
            });
          } catch (err) {
            if (isUniqueViolationError(err)) {
              throw new GmCampaignError(
                "Este personagem já possui uma delegação voluntária ativa nesta sessão.",
                409,
              );
            }
            throw err;
          }
        },

        async updatePeerLease(lease) {
          await pgTx
            .update(gmPeerDelegationLease)
            .set({
              encounterRunId: lease.encounterRunId,
              startRound: lease.startRound,
              startTurnIndex: lease.startTurnIndex,
              maxRound: lease.maxRound,
              status: lease.status,
              terminationReason: lease.terminationReason,
              terminatedByUserId: lease.terminatedByUserId,
              revision: lease.revision,
              revokedAt: lease.revokedAtMs ? new Date(lease.revokedAtMs) : null,
              completedAt: lease.completedAtMs ? new Date(lease.completedAtMs) : null,
              updatedAt: new Date(),
            })
            .where(eq(gmPeerDelegationLease.id, lease.id));
        },

        async listAbsenceLeasesForSession(cid, sid): Promise<GmPcControlLeaseRecord[]> {
          try {
            const rows = await pgTx
              .select()
              .from(gmPcControlLease)
              .where(
                and(
                  eq(gmPcControlLease.campaignId, cid),
                  eq(gmPcControlLease.sessionId, sid),
                ),
              )
              .for("update");
            return rows.map(mapAbsenceLeaseRow);
          } catch (err) {
            if (isMissingRelationError(err)) return [];
            throw err;
          }
        },

        async updateAbsenceLease(lease) {
          await pgTx
            .update(gmPcControlLease)
            .set({
              status: lease.status,
              revocationReason: lease.revocationReason,
              revokedByUserId: lease.revokedByUserId,
              revokedAt: lease.revokedAtMs ? new Date(lease.revokedAtMs) : null,
              completedAt: lease.completedAtMs ? new Date(lease.completedAtMs) : null,
              revision: lease.revision,
              updatedAt: new Date(),
            })
            .where(eq(gmPcControlLease.id, lease.id));
        },

        async findIdempotency(sid, aid, key): Promise<PeerDelegationIdempotencyRecord | null> {
          const [row] = await pgTx
            .select()
            .from(gmPeerDelegationIdempotency)
            .where(
              and(
                eq(gmPeerDelegationIdempotency.sessionId, sid),
                eq(gmPeerDelegationIdempotency.actorId, aid),
                eq(gmPeerDelegationIdempotency.idempotencyKey, key),
              ),
            );
          if (!row) return null;
          return {
            sessionId: row.sessionId,
            actorId: row.actorId,
            idempotencyKey: row.idempotencyKey,
            payloadHash: row.payloadHash,
            resultingRevision: row.resultingRevision,
            receipt: row.receipt,
          };
        },

        async saveIdempotency(record) {
          await pgTx
            .insert(gmPeerDelegationIdempotency)
            .values({
              sessionId: record.sessionId,
              actorId: record.actorId,
              idempotencyKey: record.idempotencyKey,
              payloadHash: record.payloadHash,
              resultingRevision: record.resultingRevision,
              receipt: record.receipt,
            })
            .onConflictDoNothing();
        },

        async appendEvent(event) {
          const [last] = await pgTx
            .select({ seq: gmEvent.seq })
            .from(gmEvent)
            .where(eq(gmEvent.sessionId, sessionId))
            .orderBy(desc(gmEvent.seq))
            .limit(1);
          const nextSeq = (last?.seq ?? 0) + 1;
          const id = randomUUID();
          const now = new Date();
          await pgTx.insert(gmEvent).values({
            id,
            campaignId,
            sessionId,
            seq: nextSeq,
            visibility: event.visibility,
            audienceUserIds: event.audienceUserIds ?? null,
            kind: event.kind,
            actorUserId: event.actorUserId ?? null,
            summary: event.summary,
            payload: event.payload ?? null,
            createdAt: now,
          });
          return {
            id,
            seq: nextSeq,
            visibility: event.visibility,
            ...(event.audienceUserIds ? { audienceUserIds: event.audienceUserIds } : {}),
            kind: event.kind,
            ...(event.actorUserId ? { actorUserId: event.actorUserId } : {}),
            summary: event.summary,
            ...(event.payload ? { payload: event.payload } : {}),
            createdAt: now.toISOString(),
          };
        },

        async listEvents(sid): Promise<GmEventEntry[]> {
          const rows = await pgTx
            .select()
            .from(gmEvent)
            .where(eq(gmEvent.sessionId, sid))
            .orderBy(asc(gmEvent.seq));
          return rows.map((row) => ({
            id: row.id,
            campaignId: row.campaignId,
            sessionId: row.sessionId,
            seq: row.seq,
            visibility: row.visibility,
            ...(row.audienceUserIds ? { audienceUserIds: row.audienceUserIds } : {}),
            kind: row.kind,
            ...(row.actorUserId ? { actorUserId: row.actorUserId } : {}),
            summary: row.summary,
            ...(row.payload ? { payload: row.payload } : {}),
            createdAt: row.createdAt.toISOString(),
          }));
        },
      };

      return fn(adapter);
    });
  }
}

export function createDrizzlePeerDelegationService(options?: {
  nowMs?: () => number;
  isEnabled?: () => boolean;
}): PeerDelegationService {
  return new PeerDelegationService({
    repository: new DrizzlePeerDelegationRepository(),
    now: options?.nowMs,
    isFeatureEnabled: options?.isEnabled ?? (() => isGmPeerDelegationEnabled()),
  });
}

// =========================================================================
// Wrapper de oferta com validação de participação na sessão (A + B)
// =========================================================================

export async function createPeerDelegationOfferChecked(params: {
  requesterUserId: string;
  campaignId: string;
  sessionId: string;
  rawInput: unknown;
}) {
  if (!isGmPeerDelegationEnabled()) {
    throw new GmCampaignError(
      "Delegação temporária entre colegas está desligada neste ambiente.",
      503,
    );
  }
  const heroId =
    params.rawInput &&
    typeof params.rawInput === "object" &&
    typeof (params.rawInput as { gmHeroId?: unknown }).gmHeroId === "string"
      ? (params.rawInput as { gmHeroId: string }).gmHeroId
      : null;

  if (heroId) {
    try {
      const [sess] = await db
        .select({ activeRunId: gmSession.activeRunId })
        .from(gmSession)
        .where(
          and(
            eq(gmSession.id, params.sessionId),
            eq(gmSession.campaignId, params.campaignId),
          ),
        );
      const [part] = await db
        .select({
          mode: gmSessionParticipation.mode,
          deferredAfterRunId: gmSessionParticipation.deferredAfterRunId,
        })
        .from(gmSessionParticipation)
        .where(
          and(
            eq(gmSessionParticipation.sessionId, params.sessionId),
            eq(gmSessionParticipation.gmHeroId, heroId),
          ),
        );
      if (
        part &&
        part.mode === "absent_excluded" &&
        (!sess?.activeRunId || part.deferredAfterRunId !== sess.activeRunId)
      ) {
        throw new GmCampaignError(
          "Este personagem está marcado como ausente (excluído) nesta sessão; reinclua-o antes de delegar a um colega.",
          409,
        );
      }
    } catch (err) {
      if (err instanceof GmCampaignError) throw err;
      if (!isMissingRelationError(err)) throw err;
    }
  }

  const service = createDrizzlePeerDelegationService();
  return service.createOffer(params);
}

// =========================================================================
// Helpers transacionais compartilhados (exclusividade, projeção e ciclo de vida)
// =========================================================================

export async function loadActivePeerLeasesForSessionTx(
  tx: Tx,
  params: { campaignId: string; sessionId: string; nowMs?: number; activeRunId?: string | null },
  options?: { forUpdate?: boolean },
): Promise<PeerDelegationLeaseRecord[]> {
  try {
    const baseQuery = tx
      .select()
      .from(gmPeerDelegationLease)
      .where(
        and(
          eq(gmPeerDelegationLease.campaignId, params.campaignId),
          eq(gmPeerDelegationLease.sessionId, params.sessionId),
          eq(gmPeerDelegationLease.status, "active"),
        ),
      );
    const rows = options?.forUpdate ? await baseQuery.for("update") : await baseQuery;
    const now = params.nowMs ?? Date.now();
    return rows
      .map(rowToPeerLeaseRecord)
      .filter((lease) =>
        isPeerDelegationLeaseCurrentlyValid(lease, now, params.activeRunId ?? null),
      );
  } catch (err) {
    if (isMissingRelationError(err)) return [];
    throw err;
  }
}

export async function loadPendingPeerInvitesForSessionTx(
  tx: Tx,
  params: { campaignId: string; sessionId: string; nowMs?: number },
): Promise<PeerDelegationInviteRecord[]> {
  try {
    const rows = await tx
      .select()
      .from(gmPeerDelegationInvite)
      .where(
        and(
          eq(gmPeerDelegationInvite.campaignId, params.campaignId),
          eq(gmPeerDelegationInvite.sessionId, params.sessionId),
          eq(gmPeerDelegationInvite.status, "pending"),
        ),
      );
    const now = params.nowMs ?? Date.now();
    return rows
      .map(rowToPeerInviteRecord)
      .filter((inv) => inv.expiresAtMs > now);
  } catch (err) {
    if (isMissingRelationError(err)) return [];
    throw err;
  }
}

/**
 * Verifica exclusividade: retorna a lease voluntária ativa para o herói/combatente na sessão,
 * caso exista (impede criar lease de ausência/copiloto concorrente sem revogar antes).
 */
export async function findActivePeerDelegationLeaseForHeroTx(
  tx: Tx,
  params: {
    campaignId: string;
    sessionId: string;
    gmHeroId?: string;
    combatantId?: string;
    activeRunId?: string | null;
    nowMs?: number;
  },
): Promise<PeerDelegationLeaseRecord | null> {
  const active = await loadActivePeerLeasesForSessionTx(
    tx,
    {
      campaignId: params.campaignId,
      sessionId: params.sessionId,
      activeRunId: params.activeRunId ?? null,
      nowMs: params.nowMs,
    },
    { forUpdate: true },
  );
  return (
    active.find(
      (lease) =>
        (params.gmHeroId && lease.gmHeroId === params.gmHeroId) ||
        (params.combatantId && lease.combatantId === params.combatantId),
    ) ?? null
  );
}

/**
 * Encerra leases voluntárias vinculadas ao encontro encerrado (`single_turn`, `max_rounds`,
 * `until_encounter_end`) e convites pendentes daquele encontro. Mantém `until_reclaimed`
 * ativas (exceto para heróis cuja exclusão adiada entra em vigor agora).
 */
export async function closePeerDelegationsOnEncounterEndTx(
  tx: Tx,
  params: {
    campaignId: string;
    sessionId: string;
    encounterRunId: string;
    excludedHeroIdsAfterRun?: readonly string[];
    now?: Date;
  },
): Promise<number> {
  const now = params.now ?? new Date();
  let closed = 0;
  try {
    const excludedSet = new Set(params.excludedHeroIdsAfterRun ?? []);
    const activeLeases = await tx
      .select()
      .from(gmPeerDelegationLease)
      .where(
        and(
          eq(gmPeerDelegationLease.campaignId, params.campaignId),
          eq(gmPeerDelegationLease.sessionId, params.sessionId),
          eq(gmPeerDelegationLease.status, "active"),
        ),
      )
      .for("update");

    for (const row of activeLeases) {
      const isEncounterBound =
        row.scopeKind !== "until_reclaimed" &&
        (!row.encounterRunId || row.encounterRunId === params.encounterRunId);
      const isNowExcluded = excludedSet.has(row.gmHeroId);
      if (!isEncounterBound && !isNowExcluded) continue;
      await tx
        .update(gmPeerDelegationLease)
        .set({
          status: isNowExcluded ? "revoked" : "completed",
          terminationReason: isNowExcluded ? "gm_revoked" : "encounter_ended",
          completedAt: isNowExcluded ? null : now,
          revokedAt: isNowExcluded ? now : null,
          revision: row.revision + 1,
          updatedAt: now,
        })
        .where(eq(gmPeerDelegationLease.id, row.id));
      closed += 1;
    }

    const pendingInvites = await tx
      .select()
      .from(gmPeerDelegationInvite)
      .where(
        and(
          eq(gmPeerDelegationInvite.campaignId, params.campaignId),
          eq(gmPeerDelegationInvite.sessionId, params.sessionId),
          eq(gmPeerDelegationInvite.status, "pending"),
        ),
      )
      .for("update");
    for (const inv of pendingInvites) {
      const isEncounterBound =
        inv.scopeKind !== "until_reclaimed" &&
        (!inv.encounterRunId || inv.encounterRunId === params.encounterRunId);
      const isNowExcluded = excludedSet.has(inv.gmHeroId);
      if (!isEncounterBound && !isNowExcluded) continue;
      await tx
        .update(gmPeerDelegationInvite)
        .set({
          status: "declined",
          resolutionReason: isNowExcluded ? "gm_cancelled" : "encounter_ended",
          resolvedAt: now,
          revision: inv.revision + 1,
          updatedAt: now,
        })
        .where(eq(gmPeerDelegationInvite.id, inv.id));
    }
  } catch (err) {
    if (!isMissingRelationError(err)) throw err;
  }
  return closed;
}

/**
 * Encerra todas as delegações voluntárias e convites pendentes quando a sessão fecha.
 */
export async function closePeerDelegationsOnSessionCloseTx(
  tx: Tx,
  params: { campaignId: string; sessionId: string; now?: Date },
): Promise<number> {
  const now = params.now ?? new Date();
  let closed = 0;
  try {
    const activeLeases = await tx
      .select()
      .from(gmPeerDelegationLease)
      .where(
        and(
          eq(gmPeerDelegationLease.campaignId, params.campaignId),
          eq(gmPeerDelegationLease.sessionId, params.sessionId),
          eq(gmPeerDelegationLease.status, "active"),
        ),
      )
      .for("update");
    for (const row of activeLeases) {
      await tx
        .update(gmPeerDelegationLease)
        .set({
          status: "completed",
          terminationReason: "session_closed",
          completedAt: now,
          revision: row.revision + 1,
          updatedAt: now,
        })
        .where(eq(gmPeerDelegationLease.id, row.id));
      closed += 1;
    }

    const pendingInvites = await tx
      .select()
      .from(gmPeerDelegationInvite)
      .where(
        and(
          eq(gmPeerDelegationInvite.campaignId, params.campaignId),
          eq(gmPeerDelegationInvite.sessionId, params.sessionId),
          eq(gmPeerDelegationInvite.status, "pending"),
        ),
      )
      .for("update");
    for (const inv of pendingInvites) {
      await tx
        .update(gmPeerDelegationInvite)
        .set({
          status: "declined",
          resolutionReason: "session_closed",
          resolvedAt: now,
          revision: inv.revision + 1,
          updatedAt: now,
        })
        .where(eq(gmPeerDelegationInvite.id, inv.id));
    }
  } catch (err) {
    if (!isMissingRelationError(err)) throw err;
  }
  return closed;
}

/**
 * Encerra imediatamente delegações voluntárias e convites pendentes de um herói ou usuário
 * (ex.: revogação de membro da campanha, transferência/arquivamento de herói, ou exclusão imediata na sessão).
 */
export async function revokePeerDelegationsForScopeTx(
  tx: Tx,
  params: {
    campaignId: string;
    sessionId?: string;
    gmHeroId?: string;
    userId?: string;
    reason: PeerDelegationTerminationReason;
    inviteReason: PeerDelegationInviteResolutionReason;
    actorUserId?: string;
    now?: Date;
  },
): Promise<number> {
  const now = params.now ?? new Date();
  let revoked = 0;
  try {
    const leasePreds = [
      eq(gmPeerDelegationLease.campaignId, params.campaignId),
      eq(gmPeerDelegationLease.status, "active"),
    ];
    if (params.sessionId) leasePreds.push(eq(gmPeerDelegationLease.sessionId, params.sessionId));
    if (params.gmHeroId) leasePreds.push(eq(gmPeerDelegationLease.gmHeroId, params.gmHeroId));
    if (params.userId) {
      leasePreds.push(
        or(
          eq(gmPeerDelegationLease.ownerUserId, params.userId),
          eq(gmPeerDelegationLease.recipientUserId, params.userId),
        )!,
      );
    }

    const activeLeases = await tx
      .select()
      .from(gmPeerDelegationLease)
      .where(and(...leasePreds))
      .for("update");

    for (const row of activeLeases) {
      await tx
        .update(gmPeerDelegationLease)
        .set({
          status: "revoked",
          terminationReason: params.reason,
          terminatedByUserId: params.actorUserId ?? null,
          revokedAt: now,
          revision: row.revision + 1,
          updatedAt: now,
        })
        .where(eq(gmPeerDelegationLease.id, row.id));
      revoked += 1;
    }

    const invPreds = [
      eq(gmPeerDelegationInvite.campaignId, params.campaignId),
      eq(gmPeerDelegationInvite.status, "pending"),
    ];
    if (params.sessionId) invPreds.push(eq(gmPeerDelegationInvite.sessionId, params.sessionId));
    if (params.gmHeroId) invPreds.push(eq(gmPeerDelegationInvite.gmHeroId, params.gmHeroId));
    if (params.userId) {
      invPreds.push(
        or(
          eq(gmPeerDelegationInvite.ownerUserId, params.userId),
          eq(gmPeerDelegationInvite.recipientUserId, params.userId),
        )!,
      );
    }

    const pendingInvites = await tx
      .select()
      .from(gmPeerDelegationInvite)
      .where(and(...invPreds))
      .for("update");

    for (const inv of pendingInvites) {
      await tx
        .update(gmPeerDelegationInvite)
        .set({
          status: "declined",
          resolutionReason: params.inviteReason,
          resolvedByUserId: params.actorUserId ?? null,
          resolvedAt: now,
          revision: inv.revision + 1,
          updatedAt: now,
        })
        .where(eq(gmPeerDelegationInvite.id, inv.id));
    }
  } catch (err) {
    if (!isMissingRelationError(err)) throw err;
  }
  return revoked;
}

/**
 * Converte leases/convites da sessão em visão pública filtrada por viewer para `projectSessionSnapshot`.
 * - GM vê todos os convites pendentes e leases voluntárias ativas da sessão.
 * - Jogador vê apenas convites onde é dono ou destinatário, e leases onde é dono ou destinatário
 *   (mais resumo público de delegação de colegas da Mesa sem vazar dados privados).
 */
export function filterPeerDelegationForViewer(params: {
  viewerRole: "gm" | "player";
  viewerUserId: string;
  invites: readonly PeerDelegationInviteRecord[];
  leases: readonly PeerDelegationLeaseRecord[];
  featureEnabled: boolean;
}): {
  featureEnabled: boolean;
  pendingInvites: PublicPeerDelegationInviteView[];
  activeLeases: PublicPeerDelegationLeaseView[];
} {
  const visibleInvites =
    params.viewerRole === "gm"
      ? params.invites
      : params.invites.filter(
          (i) =>
            i.ownerUserId === params.viewerUserId ||
            i.recipientUserId === params.viewerUserId,
        );
  const visibleLeases =
    params.viewerRole === "gm"
      ? params.leases
      : params.leases.filter(
          (l) =>
            l.ownerUserId === params.viewerUserId ||
            l.recipientUserId === params.viewerUserId,
        );
  return {
    featureEnabled: params.featureEnabled,
    pendingInvites: visibleInvites.map(toPublicPeerDelegationInviteView),
    activeLeases: visibleLeases.map(toPublicPeerDelegationLeaseView),
  };
}

/**
 * Expira convites pendentes já vencidos para higiene transacional.
 */
export async function expireStalePeerInvitesTx(
  tx: Tx,
  params: { sessionId: string; inviteIds: readonly string[]; now?: Date },
): Promise<void> {
  if (params.inviteIds.length === 0) return;
  const now = params.now ?? new Date();
  await tx
    .update(gmPeerDelegationInvite)
    .set({
      status: "expired",
      resolutionReason: "invite_ttl_expired",
      resolvedAt: now,
      updatedAt: now,
    })
    .where(
      and(
        eq(gmPeerDelegationInvite.sessionId, params.sessionId),
        eq(gmPeerDelegationInvite.status, "pending"),
        inArray(gmPeerDelegationInvite.id, [...params.inviteIds]),
      ),
    );
}
