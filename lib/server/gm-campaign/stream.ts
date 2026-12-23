import { and, eq, gt, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { gmMember, gmSession, session } from "@/lib/db/schema";
import type { GmSessionPhase } from "@/lib/game/gm-campaign/types";
import { assertCampaignUuid, assertEntityUuid, gmApi } from "./api";
import { GmCampaignError } from "./errors";

function pollDelayFor(phase: GmSessionPhase): number {
  if (phase === "combat") return 1000;
  if (phase === "scene") return 2500;
  return 5000;
}

/**
 * SSE adaptativo de invalidação para a sessão de Campanha com Mestre.
 * Revalida membership ativa + sessão de login a cada tick; envia apenas o número da revisão
 * (nunca envia payload privado ou segredo do GM no stream).
 */
export function gmSessionStream(
  request: Request,
  campaignId: string,
  sessionId: string,
) {
  return gmApi(request, async ({ userId, sessionId: authSessionId }) => {
    const cid = assertCampaignUuid(campaignId);
    const sid = assertEntityUuid(sessionId, "Sessão");
    async function readState(): Promise<{ revision: number; phase: GmSessionPhase } | undefined> {
      const [row] = await db
        .select({
          revision: gmSession.revision,
          phase: gmSession.phase,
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

    const initial = await readState();
    if (!initial) {
      throw new GmCampaignError("Sessão indisponível.", 404);
    }

    const encoder = new TextEncoder();
    let stop: (cancelled?: boolean) => void;
    const stream = new ReadableStream({
      start(controller) {
        let lastRevision = initial.revision;
        let closed = false;
        let pollTimer: ReturnType<typeof setTimeout> | undefined;

        const send = (revision: number) =>
          controller.enqueue(encoder.encode(`data: ${revision}\n\n`));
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
            pollTimer = setTimeout(tick, pollDelayFor(current.phase));
          } catch {
            stop();
          }
        }

        if (request.signal.aborted) return stop();
        request.signal.addEventListener("abort", abort);
        send(initial.revision);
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
