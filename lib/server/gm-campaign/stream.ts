import { and, desc, eq, gt, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  gmCopilotCombatDelegation,
  gmCopilotProposal,
  gmMember,
  gmPcControlLease,
  gmPeerDelegationInvite,
  gmPeerDelegationLease,
  gmSession,
  gmSessionPresence,
  session,
} from "@/lib/db/schema";
import {
  evaluateMemberSessionPresence,
  type SessionPresenceTabSample,
} from "@/lib/game/gm-campaign/presence";
import type { GmSessionPhase } from "@/lib/game/gm-campaign/types";
import { assertCampaignUuid, assertEntityUuid, gmApi } from "./api";
import { GmCampaignError } from "./errors";

function pollDelayFor(phase: GmSessionPhase): number {
  if (phase === "combat") return 1000;
  if (phase === "scene") return 2500;
  return 5000;
}

function isMissingRelationError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code =
    (err as { code?: unknown; cause?: { code?: unknown } }).code ??
    (err as { cause?: { code?: unknown } }).cause?.code;
  return code === "42P01";
}

/**
 * SSE adaptativo de invalidação para a sessão de Campanha com Mestre.
 * Revalida membership ativa + sessão de login a cada tick; envia apenas o número da revisão
 * (nunca envia payload privado ou segredo do GM no stream).
 * Para o Mestre (role === "gm"), envia também `event: proposals` com um fingerprint leve
 * (contagem + epoch da última atualização) quando há alteração na fila privada de propostas.
 * Jogadores NUNCA recebem `event: proposals`.
 */
export function gmSessionStream(
  request: Request,
  campaignId: string,
  sessionId: string,
) {
  return gmApi(request, async ({ userId, sessionId: authSessionId }) => {
    const cid = assertCampaignUuid(campaignId);
    const sid = assertEntityUuid(sessionId, "Sessão");
    async function readState(): Promise<
      { revision: number; phase: GmSessionPhase; openedAt: Date; role: "gm" | "player" } | undefined
    > {
      const [row] = await db
        .select({
          revision: gmSession.revision,
          phase: gmSession.phase,
          openedAt: gmSession.openedAt,
          role: gmMember.role,
        })
        .from(gmSession)
        .innerJoin(
          gmMember,
          and(
            eq(gmMember.campaignId, gmSession.campaignId),
            eq(gmMember.userId, userId),
            eq(gmMember.status, "active"),
          ),
        )
        .innerJoin(
          session,
          and(
            eq(session.id, authSessionId),
            eq(session.userId, userId),
            gt(session.expiresAt, sql`now()`),
          ),
        )
        .where(
          and(
            eq(gmSession.id, sid),
            eq(gmSession.campaignId, cid),
          ),
        );
      return row;
    }

    async function readProposalsFingerprint(): Promise<string> {
      try {
        const [row] = await db
          .select({
            count: sql<number>`count(*)::int`,
            maxEpoch: sql<string>`coalesce(max(extract(epoch from ${gmCopilotProposal.updatedAt})), 0)::text`,
          })
          .from(gmCopilotProposal)
          .where(
            and(
              eq(gmCopilotProposal.sessionId, sid),
              eq(gmCopilotProposal.campaignId, cid),
              eq(gmCopilotProposal.status, "pending"),
              gt(gmCopilotProposal.expiresAt, sql`now()`),
            ),
          );
        return `${row?.count ?? 0}:${row?.maxEpoch ?? "0"}`;
      } catch (err) {
        if (isMissingRelationError(err)) return "0:0";
        throw err;
      }
    }

    async function readDelegationFingerprint(): Promise<string> {
      try {
        const [row] = await db
          .select({
            id: gmCopilotCombatDelegation.id,
            status: gmCopilotCombatDelegation.status,
            updatedEpoch: sql<string>`extract(epoch from ${gmCopilotCombatDelegation.updatedAt})::text`,
          })
          .from(gmCopilotCombatDelegation)
          .where(
            and(
              eq(gmCopilotCombatDelegation.sessionId, sid),
              eq(gmCopilotCombatDelegation.campaignId, cid),
            ),
          )
          .orderBy(desc(gmCopilotCombatDelegation.updatedAt))
          .limit(1);
        return row ? `${row.status}:${row.id}:${row.updatedEpoch}` : "none:0:0";
      } catch (err) {
        if (isMissingRelationError(err)) return "none:0:0";
        throw err;
      }
    }

    async function readPresenceFingerprint(sessionOpenedAt: Date): Promise<string> {
      try {
        const [members, rows, activeLeaseRow, peerLeaseRow, peerInviteRow] = await Promise.all([
          db
            .select({ userId: gmMember.userId })
            .from(gmMember)
            .where(and(eq(gmMember.campaignId, cid), eq(gmMember.status, "active"))),
          db
            .select({
              userId: gmSessionPresence.userId,
              clientTabId: gmSessionPresence.clientTabId,
              visibilityState: gmSessionPresence.visibilityState,
              lastHeartbeatAt: gmSessionPresence.lastHeartbeatAt,
              disconnectedAt: gmSessionPresence.disconnectedAt,
            })
            .from(gmSessionPresence)
            .where(
              and(
                eq(gmSessionPresence.sessionId, sid),
                eq(gmSessionPresence.campaignId, cid),
              ),
            ),
          db
            .select({
              count: sql<number>`count(*)::int`,
              maxEpoch: sql<string>`coalesce(max(extract(epoch from ${gmPcControlLease.updatedAt})), 0)::text`,
            })
            .from(gmPcControlLease)
            .where(
              and(
                eq(gmPcControlLease.sessionId, sid),
                eq(gmPcControlLease.campaignId, cid),
                eq(gmPcControlLease.status, "active"),
              ),
            )
            .catch(() => [{ count: 0, maxEpoch: "0" }]),
          db
            .select({
              count: sql<number>`count(*)::int`,
              maxEpoch: sql<string>`coalesce(max(extract(epoch from ${gmPeerDelegationLease.updatedAt})), 0)::text`,
            })
            .from(gmPeerDelegationLease)
            .where(
              and(
                eq(gmPeerDelegationLease.sessionId, sid),
                eq(gmPeerDelegationLease.campaignId, cid),
                eq(gmPeerDelegationLease.status, "active"),
              ),
            )
            .catch(() => [{ count: 0, maxEpoch: "0" }]),
          db
            .select({
              count: sql<number>`count(*)::int`,
              maxEpoch: sql<string>`coalesce(max(extract(epoch from ${gmPeerDelegationInvite.updatedAt})), 0)::text`,
            })
            .from(gmPeerDelegationInvite)
            .where(
              and(
                eq(gmPeerDelegationInvite.sessionId, sid),
                eq(gmPeerDelegationInvite.campaignId, cid),
                eq(gmPeerDelegationInvite.status, "pending"),
              ),
            )
            .catch(() => [{ count: 0, maxEpoch: "0" }]),
        ]);
        const tabsByUser = new Map<string, SessionPresenceTabSample[]>();
        for (const r of rows) {
          const list = tabsByUser.get(r.userId) ?? [];
          list.push({
            clientTabId: r.clientTabId,
            visibilityState: r.visibilityState,
            lastHeartbeatAtMs: r.lastHeartbeatAt.getTime(),
            disconnectedAtMs: r.disconnectedAt ? r.disconnectedAt.getTime() : null,
          });
          tabsByUser.set(r.userId, list);
        }
        const nowMs = Date.now();
        const openedAtMs = sessionOpenedAt.getTime();
        // Fingerprint opaco sem expor userIds nem dados pessoais no stream
        let onlineCount = 0;
        let absentCount = 0;
        let indeterminateCount = 0;
        const states: string[] = [];
        const sortedIds = members.map((m) => m.userId).sort();
        for (const uid of sortedIds) {
          const st = evaluateMemberSessionPresence({
            tabs: tabsByUser.get(uid) ?? [],
            sessionOpenedAtMs: openedAtMs,
            nowMs,
            presenceTrackingAvailable: true,
          });
          if (st === "online") onlineCount += 1;
          else if (st === "absent") absentCount += 1;
          else indeterminateCount += 1;
          states.push(st[0]!);
        }
        const leaseFp = activeLeaseRow?.[0]
          ? `${activeLeaseRow[0].count}:${activeLeaseRow[0].maxEpoch}`
          : "0:0";
        const peerFp = `${peerLeaseRow?.[0]?.count ?? 0}:${peerLeaseRow?.[0]?.maxEpoch ?? "0"}:${peerInviteRow?.[0]?.count ?? 0}:${peerInviteRow?.[0]?.maxEpoch ?? "0"}`;
        return `${onlineCount}:${absentCount}:${indeterminateCount}:${states.join("")}:${leaseFp}:${peerFp}`;
      } catch (err) {
        if (isMissingRelationError(err)) return "0:0:0:";
        throw err;
      }
    }

    const initial = await readState();
    if (!initial) {
      throw new GmCampaignError("Sessão indisponível.", 404);
    }

    const initialPresenceFp = await readPresenceFingerprint(initial.openedAt);
    const initialProposalsFp =
      initial.role === "gm" ? await readProposalsFingerprint() : null;
    const initialDelegationFp =
      initial.role === "gm" ? await readDelegationFingerprint() : null;

    const encoder = new TextEncoder();
    let stop: (cancelled?: boolean) => void;
    const stream = new ReadableStream({
      start(controller) {
        let lastRevision = initial.revision;
        let lastPresenceFp = initialPresenceFp;
        let lastProposalsFp = initialProposalsFp ?? "0:0";
        let lastDelegationFp = initialDelegationFp ?? "none:0:0";
        let closed = false;
        let pollTimer: ReturnType<typeof setTimeout> | undefined;

        const send = (revision: number) =>
          controller.enqueue(encoder.encode(`data: ${revision}\n\n`));
        const sendPresence = (fp: string) =>
          controller.enqueue(encoder.encode(`event: presence\ndata: ${fp}\n\n`));
        const sendProposals = (fp: string) =>
          controller.enqueue(
            encoder.encode(`event: proposals\ndata: ${fp}\n\n`),
          );
        const sendDelegation = (fp: string) =>
          controller.enqueue(
            encoder.encode(`event: delegation\ndata: ${fp}\n\n`),
          );
        const abort = () => stop();
        const limit = setTimeout(abort, 50_000);
        const heartbeat = setInterval(
          () => controller.enqueue(encoder.encode(": ping\n\n")),
          15_000,
        );

        stop = (cancelled = false) => {
          if (closed) return;
          closed = true;
          if (pollTimer) clearTimeout(pollTimer);
          clearInterval(heartbeat);
          clearTimeout(limit);
          request.signal.removeEventListener("abort", abort);
          if (!cancelled) controller.close();
        };

        async function tick() {
          try {
            const current = await readState();
            if (closed) return;
            if (!current) return stop();
            if (current.revision !== lastRevision) {
              lastRevision = current.revision;
              send(current.revision);
            }
            const nextPresenceFp = await readPresenceFingerprint(current.openedAt);
            if (!closed && nextPresenceFp !== lastPresenceFp) {
              lastPresenceFp = nextPresenceFp;
              sendPresence(nextPresenceFp);
            }
            if (current.role === "gm") {
              const [fp, delFp] = await Promise.all([
                readProposalsFingerprint(),
                readDelegationFingerprint(),
              ]);
              if (!closed && fp !== lastProposalsFp) {
                lastProposalsFp = fp;
                sendProposals(fp);
              }
              if (!closed && delFp !== lastDelegationFp) {
                lastDelegationFp = delFp;
                sendDelegation(delFp);
              }
            }
            pollTimer = setTimeout(tick, pollDelayFor(current.phase));
          } catch {
            stop();
          }
        }

        if (request.signal.aborted) return stop();
        request.signal.addEventListener("abort", abort);
        send(initial.revision);
        if (
          initial.role === "gm" &&
          initialProposalsFp &&
          !initialProposalsFp.startsWith("0:")
        ) {
          sendProposals(initialProposalsFp);
        }
        if (
          initial.role === "gm" &&
          initialDelegationFp &&
          !initialDelegationFp.startsWith("none:")
        ) {
          sendDelegation(initialDelegationFp);
        }
        pollTimer = setTimeout(tick, pollDelayFor(initial.phase));
      },
      cancel() {
        stop(true);
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "private, no-store, no-transform",
        "X-Accel-Buffering": "no",
        "X-Robots-Tag": "noindex",
      },
    });
  });
}
