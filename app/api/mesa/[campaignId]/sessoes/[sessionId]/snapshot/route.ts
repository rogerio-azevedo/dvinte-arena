import {
  assertCampaignUuid,
  assertEntityUuid,
  gmApi,
} from "@/lib/server/gm-campaign/api";
import { readGmSessionSnapshot } from "@/lib/server/gm-campaign/store";

type Context = { params: Promise<{ campaignId: string; sessionId: string }> };

export function GET(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, sessionId } = await ctx.params;
    const url = new URL(request.url);
    const viewAsPlayer = url.searchParams.get("viewAs") === "player";
    return readGmSessionSnapshot(
      userId,
      assertCampaignUuid(campaignId),
      assertEntityUuid(sessionId, "Sessão"),
      { viewAsPlayer },
    );
  });
}
