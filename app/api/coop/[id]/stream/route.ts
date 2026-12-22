import { and, eq, gt, isNotNull, isNull, sql } from "drizzle-orm";
import {
  campaign,
  campaignMember,
  campaignSession,
  session,
} from "@/lib/db/schema";
import { db } from "@/lib/db/client";
import { coopApi, campaignId, type Context } from "@/lib/server/campaign/api";
import { LobbyError } from "@/lib/server/lobby-input";
import { versionStream } from "@/lib/server/version-stream";

export function GET(request: Request, ctx: Context) {
  return coopApi(request, async (userId, sessionId) => {
    const id = await campaignId(ctx);
    async function read() {
      const [row] = await db
        .select({ revision: campaign.revision })
        .from(campaign)
        .innerJoin(campaignMember, eq(campaignMember.campaignId, campaign.id))
        .innerJoin(
          session,
          and(
            eq(session.id, sessionId),
            eq(session.userId, userId),
            gt(session.expiresAt, sql`now()`),
          ),
        )
        .leftJoin(
          campaignSession,
          and(
            eq(campaignSession.campaignId, campaign.id),
            isNull(campaignSession.closedAt),
          ),
        )
        .where(
          and(
            eq(campaign.id, id),
            eq(campaignMember.userId, userId),
            isNotNull(campaignMember.acceptedAt),
            sql`(${campaignSession.id} is null or ${campaignSession.participants} ? ${userId})`,
          ),
        );
      return row?.revision;
    }
    const version = await read();
    if (version === undefined)
      throw new LobbyError("Acesso indisponível.", 404);
    return versionStream(request, version, read);
  });
}
