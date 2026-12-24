import { worldMapPinRevealSchema } from "@/lib/game/gm-campaign/world-map";
import {
  assertCampaignUuid,
  assertEntityUuid,
  gmApi,
  parseGmBody,
} from "@/lib/server/gm-campaign/api";
import { revealWorldMapPin } from "@/lib/server/gm-campaign/world-map-journey-store";

type Context = { params: Promise<{ campaignId: string; pinId: string }> };

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, pinId } = await ctx.params;
    const input = await parseGmBody(request, worldMapPinRevealSchema);
    return revealWorldMapPin(
      userId,
      assertCampaignUuid(campaignId),
      assertEntityUuid(pinId, "Ponto do mapa"),
      input,
    );
  });
}
