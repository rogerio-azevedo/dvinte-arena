import { and, eq, gt, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  arena,
  arenaParticipant,
  lobby,
  lobbyPlayer,
  session,
} from "@/lib/db/schema";
import { assertCampaignParticipantStillAuthorized } from "./arena-sandbox/resolver";
import { lobbyApi } from "./lobby-api";
import { LobbyError } from "./lobby-input";

export function memberStream(
  request: Request,
  kind: "arena" | "lobby",
  id: string,
) {
  return lobbyApi(request, async ({ userId, sessionId }) => {
    async function readVersion() {
      const active = and(
        eq(session.id, sessionId),
        eq(session.userId, userId),
        gt(session.expiresAt, sql`now()`),
      );
      if (kind === "lobby") {
        const [row] = await db
          .select({ version: lobby.version })
          .from(lobby)
          .innerJoin(lobbyPlayer, eq(lobbyPlayer.lobbyId, lobby.id))
          .innerJoin(session, active)
          .where(and(eq(lobby.id, id), eq(lobbyPlayer.userId, userId)));
        return row?.version;
      }
      const [row] = await db
        .select({
          version: arena.version,
          sourceKind: arenaParticipant.sourceKind,
          sourceCampaignId: arenaParticipant.sourceCampaignId,
          sourceGmHeroId: arenaParticipant.sourceGmHeroId,
        })
        .from(arena)
        .innerJoin(
          arenaParticipant,
          eq(arenaParticipant.arenaId, arena.id),
        )
        .innerJoin(session, active)
        .where(
          and(eq(arena.id, id), eq(arenaParticipant.userId, userId)),
        );
      if (!row) return undefined;
      if (
        row.sourceKind === "campaign-hero" &&
        row.sourceCampaignId &&
        row.sourceGmHeroId
      ) {
        const check = await assertCampaignParticipantStillAuthorized(db, {
          userId,
          campaignId: row.sourceCampaignId,
          heroId: row.sourceGmHeroId,
          surface: "arena_stream",
        });
        if (!check.ok) return undefined;
      }
      return row.version;
    }
    const initial = await readVersion();
    if (initial === undefined)
      throw new LobbyError("Acesso indisponível.", 404);
    return versionStream(request, initial, readVersion, true);
  });
}

export function versionStream(
  request: Request,
  initial: number,
  readVersion: () => Promise<number | undefined>,
  presence = false,
) {
  const encoder = new TextEncoder();
  let stop: (cancelled?: boolean) => void;
  const stream = new ReadableStream({
    start(controller) {
      let last = initial;
      let closed = false;
      let poll: ReturnType<typeof setTimeout>;
      const send = (version: number) =>
        controller.enqueue(encoder.encode(`data: ${version}\n\n`));
      const abort = () => stop();
      const limit = setTimeout(abort, 50000);
      const heartbeat = setInterval(
        () => controller.enqueue(encoder.encode(presence ? "event: presence\ndata: ping\n\n" : ": ping\n\n")),
        15000,
      );
      stop = (cancelled = false) => {
        if (closed) return;
        closed = true;
        clearTimeout(poll);
        clearInterval(heartbeat);
        clearTimeout(limit);
        request.signal.removeEventListener("abort", abort);
        if (!cancelled) controller.close();
      };
      async function tick() {
        try {
          const version = await readVersion();
          if (closed) return;
          if (version === undefined) return stop();
          if (last !== version) send(version);
          last = version;
          poll = setTimeout(tick, 1000);
        } catch {
          stop();
        }
      }
      if (request.signal.aborted) return stop();
      request.signal.addEventListener("abort", abort);
      send(initial);
      poll = setTimeout(tick, 1000);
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
    },
  });
}
