import { updateCampaignInputSchema } from "@/lib/game/gm-campaign/schemas";
import { assertCampaignUuid, gmApi, parseGmBody } from "@/lib/server/gm-campaign/api";
import { getGmCampaignDetail, updateGmCampaign } from "@/lib/server/gm-campaign/store";

type Context = { params: Promise<{ campaignId: string }> };

export function GET(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId } = await ctx.params;
    return getGmCampaignDetail(userId, assertCampaignUuid(campaignId));
  });
}

export function PATCH(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId } = await ctx.params;
    const input = await parseGmBody(request, updateCampaignInputSchema);
    return updateGmCampaign(userId, assertCampaignUuid(campaignId), input);
  });
}
