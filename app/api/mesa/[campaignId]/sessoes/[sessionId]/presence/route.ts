import { sessionPresenceHeartbeatSchema } from "@/lib/game/gm-campaign/presence";
import {
  assertCampaignUuid,
  assertEntityUuid,
  gmApi,
  parseGmBody,
} from "@/lib/server/gm-campaign/api";
import { reclaimOwnerLeasesOnPresenceTx } from "@/lib/server/gm-campaign/pc-control-store";
import { recordSessionPresenceHeartbeat } from "@/lib/server/gm-campaign/presence-store";

type Context = { params: Promise<{ campaignId: string; sessionId: string }> };

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId, sessionId: authSessionId }) => {
    const { campaignId, sessionId } = await ctx.params;
    const input = await parseGmBody(request, sessionPresenceHeartbeatSchema, {
      maxBytes: 4096,
    });
    return recordSessionPresenceHeartbeat({
      userId,
      authSessionId,
      campaignId: assertCampaignUuid(campaignId),
      sessionId: assertEntityUuid(sessionId, "Sessão"),
      input,
      onActivePresenceTx: reclaimOwnerLeasesOnPresenceTx,
    });
  });
}
