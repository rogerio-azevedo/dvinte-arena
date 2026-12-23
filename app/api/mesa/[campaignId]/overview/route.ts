import { campaignProfilePatchSchema } from "@/lib/game/gm-campaign/organizer";
import { assertCampaignUuid, gmApi, parseGmBody } from "@/lib/server/gm-campaign/api";
import {
  getCampaignOverview,
  upsertCampaignProfile,
} from "@/lib/server/gm-campaign/organizer-store";

type Context = { params: Promise<{ campaignId: string }> };

export function GET(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId } = await ctx.params;
    return getCampaignOverview(userId, assertCampaignUuid(campaignId));
  });
}

export function PATCH(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId } = await ctx.params;
    const input = await parseGmBody(request, campaignProfilePatchSchema);
    return upsertCampaignProfile(userId, assertCampaignUuid(campaignId), input);
  });
}
