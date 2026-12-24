import { worldMapPinCreateSchema } from "@/lib/game/gm-campaign/world-map";
import { assertCampaignUuid, gmApi, parseGmBody } from "@/lib/server/gm-campaign/api";
import { createWorldMapPin } from "@/lib/server/gm-campaign/world-map-store";

type Context = { params: Promise<{ campaignId: string }> };

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId } = await ctx.params;
    const input = await parseGmBody(request, worldMapPinCreateSchema);
    return createWorldMapPin(userId, assertCampaignUuid(campaignId), input);
  });
}
