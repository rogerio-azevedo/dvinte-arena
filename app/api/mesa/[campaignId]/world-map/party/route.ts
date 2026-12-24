import { worldMapPartyStateUpsertSchema } from "@/lib/game/gm-campaign/world-map";
import { assertCampaignUuid, gmApi, parseGmBody } from "@/lib/server/gm-campaign/api";
import { upsertWorldMapPartyState } from "@/lib/server/gm-campaign/world-map-journey-store";

type Context = { params: Promise<{ campaignId: string }> };

export function PUT(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId } = await ctx.params;
    const input = await parseGmBody(request, worldMapPartyStateUpsertSchema);
    return upsertWorldMapPartyState(userId, assertCampaignUuid(campaignId), input);
  });
}
