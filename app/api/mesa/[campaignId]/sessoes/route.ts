import { openSessionInputSchema } from "@/lib/game/gm-campaign/schemas";
import { assertCampaignUuid, gmApi, parseGmBody } from "@/lib/server/gm-campaign/api";
import { openGmSession } from "@/lib/server/gm-campaign/store";

type Context = { params: Promise<{ campaignId: string }> };

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId } = await ctx.params;
    const input = await parseGmBody(request, openSessionInputSchema);
    return openGmSession(userId, assertCampaignUuid(campaignId), input);
  });
}
