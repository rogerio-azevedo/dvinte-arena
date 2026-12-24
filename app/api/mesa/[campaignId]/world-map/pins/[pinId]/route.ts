import {
  worldMapPinPatchSchema,
  worldMapPinRestoreSchema,
} from "@/lib/game/gm-campaign/world-map";
import {
  assertCampaignUuid,
  assertEntityUuid,
  gmApi,
  parseGmBody,
} from "@/lib/server/gm-campaign/api";
import {
  archiveWorldMapPin,
  restoreWorldMapPin,
  updateWorldMapPin,
} from "@/lib/server/gm-campaign/world-map-store";

type Context = { params: Promise<{ campaignId: string; pinId: string }> };

export function PATCH(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, pinId } = await ctx.params;
    const input = await parseGmBody(request, worldMapPinPatchSchema);
    return updateWorldMapPin(
      userId,
      assertCampaignUuid(campaignId),
      assertEntityUuid(pinId, "Ponto do mapa"),
      input,
    );
  });
}

export function DELETE(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, pinId } = await ctx.params;
    return archiveWorldMapPin(
      userId,
      assertCampaignUuid(campaignId),
      assertEntityUuid(pinId, "Ponto do mapa"),
    );
  });
}

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, pinId } = await ctx.params;
    await parseGmBody(request, worldMapPinRestoreSchema);
    return restoreWorldMapPin(
      userId,
      assertCampaignUuid(campaignId),
      assertEntityUuid(pinId, "Ponto do mapa"),
    );
  });
}
