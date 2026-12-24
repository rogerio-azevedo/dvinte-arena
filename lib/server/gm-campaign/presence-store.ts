import { and, eq, lt } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { gmMember, gmSession, gmSessionPresence } from "@/lib/db/schema";
import {
  evaluateMemberSessionPresence,
  SESSION_PRESENCE_RETENTION_MS,
  type GmSessionPresenceState,
  type SessionPresenceHeartbeatInput,
  type SessionPresenceTabSample,
} from "@/lib/game/gm-campaign/presence";
import { GmCampaignError } from "./errors";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

function isMissingRelationError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const code =
    (err as { code?: unknown; cause?: { code?: unknown } }).code ??
    (err as { cause?: { code?: unknown } }).cause?.code;
  return code === "42P01";
}

/**
 * Carrega o mapa de presença real por usuário para uma sessão específica.
 * Nunca usa `gm_member.last_seen_at`, último login ou heartbeat do Mestre para inferir
 * presença de outro participante. Se a tabela ainda não existir (rollback/migração),
 * falha fechado retornando `indeterminate` para todos.
 */
export async function loadSessionPresenceMapTx(
  tx: Tx,
  params: {
    campaignId: string;
    sessionId: string;
    sessionOpenedAt: Date;
    memberUserIds: readonly string[];
    nowMs: number;
  },
): Promise<Map<string, GmSessionPresenceState>> {
  const result = new Map<string, GmSessionPresenceState>();
  const openedAtMs = params.sessionOpenedAt.getTime();

  let rows: Array<typeof gmSessionPresence.$inferSelect>;
  try {
    rows = await tx
      .select()
      .from(gmSessionPresence)
      .where(
        and(
          eq(gmSessionPresence.sessionId, params.sessionId),
          eq(gmSessionPresence.campaignId, params.campaignId),
        ),
      );
  } catch (err) {
    if (isMissingRelationError(err)) {
      for (const uid of params.memberUserIds) {
        result.set(uid, "indeterminate");
      }
      return result;
    }
    throw err;
  }

  const tabsByUser = new Map<string, SessionPresenceTabSample[]>();
  for (const row of rows) {
    const list = tabsByUser.get(row.userId) ?? [];
    list.push({
      clientTabId: row.clientTabId,
      visibilityState: row.visibilityState,
      lastHeartbeatAtMs: row.lastHeartbeatAt.getTime(),
      disconnectedAtMs: row.disconnectedAt ? row.disconnectedAt.getTime() : null,
    });
    tabsByUser.set(row.userId, list);
  }

  for (const uid of params.memberUserIds) {
    result.set(
      uid,
      evaluateMemberSessionPresence({
        tabs: tabsByUser.get(uid) ?? [],
        sessionOpenedAtMs: openedAtMs,
        nowMs: params.nowMs,
        presenceTrackingAvailable: true,
      }),
    );
  }

  return result;
}

export interface RecordPresenceHeartbeatResult {
  ok: true;
  presenceState: GmSessionPresenceState;
  serverNow: string;
  reclaimedLeases: Array<{
    leaseId: string;
    heroId: string;
    heroName: string;
    controller: string;
  }>;
}

/**
 * Registra heartbeat ou saída (`leave`) exclusivamente para o próprio usuário autenticado
 * (`userId` + `authSessionId`). Nunca aceita falsificação de outro participante.
 */
export async function recordSessionPresenceHeartbeat(params: {
  userId: string;
  authSessionId: string;
  campaignId: string;
  sessionId: string;
  input: SessionPresenceHeartbeatInput;
  onActivePresenceTx?: (
    tx: Tx,
    ctx: {
      campaignId: string;
      sessionId: string;
      userId: string;
      memberAlias: string;
      now: Date;
    },
  ) => Promise<RecordPresenceHeartbeatResult["reclaimedLeases"]>;
}): Promise<RecordPresenceHeartbeatResult> {
  return db.transaction(async (tx) => {
    const [member] = await tx
      .select()
      .from(gmMember)
      .where(
        and(
          eq(gmMember.campaignId, params.campaignId),
          eq(gmMember.userId, params.userId),
          eq(gmMember.status, "active"),
        ),
      );
    if (!member) {
      throw new GmCampaignError("Sessão indisponível.", 404);
    }

    const [sess] = await tx
      .select({
        id: gmSession.id,
        phase: gmSession.phase,
        openedAt: gmSession.openedAt,
      })
      .from(gmSession)
      .where(
        and(
          eq(gmSession.id, params.sessionId),
          eq(gmSession.campaignId, params.campaignId),
        ),
      );
    if (!sess) {
      throw new GmCampaignError("Sessão indisponível.", 404);
    }

    const now = new Date();
    const nowMs = now.getTime();

    if (sess.phase === "closed") {
      return {
        ok: true,
        presenceState: "absent",
        serverNow: now.toISOString(),
        reclaimedLeases: [],
      };
    }

    const isLeave = params.input.status === "leave";

    try {
      await tx
        .insert(gmSessionPresence)
        .values({
          sessionId: sess.id,
          campaignId: params.campaignId,
          userId: params.userId,
          clientTabId: params.input.clientTabId,
          authSessionId: params.authSessionId,
          visibilityState: params.input.visibilityState,
          lastHeartbeatAt: now,
          disconnectedAt: isLeave ? now : null,
          createdAt: now,
        })
        .onConflictDoUpdate({
          target: [
            gmSessionPresence.sessionId,
            gmSessionPresence.userId,
            gmSessionPresence.clientTabId,
          ],
          set: {
            authSessionId: params.authSessionId,
            visibilityState: params.input.visibilityState,
            lastHeartbeatAt: now,
            disconnectedAt: isLeave ? now : null,
          },
        });

      // Limpeza leve por expiração (24h)
      const cutoff = new Date(nowMs - SESSION_PRESENCE_RETENTION_MS);
      await tx
        .delete(gmSessionPresence)
        .where(
          and(
            eq(gmSessionPresence.sessionId, sess.id),
            lt(gmSessionPresence.lastHeartbeatAt, cutoff),
          ),
        );
    } catch (err) {
      if (isMissingRelationError(err)) {
        return {
          ok: true,
          presenceState: "indeterminate",
          serverNow: now.toISOString(),
          reclaimedLeases: [],
        };
      }
      throw err;
    }

    let reclaimedLeases: RecordPresenceHeartbeatResult["reclaimedLeases"] = [];
    if (!isLeave && params.onActivePresenceTx) {
      reclaimedLeases = await params.onActivePresenceTx(tx, {
        campaignId: params.campaignId,
        sessionId: sess.id,
        userId: params.userId,
        memberAlias: member.alias,
        now,
      });
    }

    const presenceMap = await loadSessionPresenceMapTx(tx, {
      campaignId: params.campaignId,
      sessionId: sess.id,
      sessionOpenedAt: sess.openedAt,
      memberUserIds: [params.userId],
      nowMs,
    });

    return {
      ok: true,
      presenceState: presenceMap.get(params.userId) ?? "indeterminate",
      serverNow: now.toISOString(),
      reclaimedLeases,
    };
  });
}
