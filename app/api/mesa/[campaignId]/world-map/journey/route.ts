import { worldMapJourneyEventCreateSchema } from "@/lib/game/gm-campaign/world-map";
import { assertCampaignUuid, gmApi, parseGmBody } from "@/lib/server/gm-campaign/api";
import { createWorldMapJourneyEvent } from "@/lib/server/gm-campaign/world-map-journey-store";

type Context = { params: Promise<{ campaignId: string }> };

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId } = await ctx.params;
    const input = await parseGmBody(request, worldMapJourneyEventCreateSchema);
    return createWorldMapJourneyEvent(userId, assertCampaignUuid(campaignId), input);
  });
}
