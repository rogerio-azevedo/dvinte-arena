import {
  worldMapPinRestoreSchema,
  worldMapRoutePatchSchema,
} from "@/lib/game/gm-campaign/world-map";
import {
  assertCampaignUuid,
  assertEntityUuid,
  gmApi,
  parseGmBody,
} from "@/lib/server/gm-campaign/api";
import {
  archiveWorldMapRoute,
  restoreWorldMapRoute,
  updateWorldMapRoute,
} from "@/lib/server/gm-campaign/world-map-journey-store";

type Context = { params: Promise<{ campaignId: string; routeId: string }> };

export function PATCH(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, routeId } = await ctx.params;
    const input = await parseGmBody(request, worldMapRoutePatchSchema);
    return updateWorldMapRoute(
      userId,
      assertCampaignUuid(campaignId),
      assertEntityUuid(routeId, "Rota do mapa"),
      input,
    );
  });
}

export function DELETE(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, routeId } = await ctx.params;
    return archiveWorldMapRoute(
      userId,
      assertCampaignUuid(campaignId),
      assertEntityUuid(routeId, "Rota do mapa"),
    );
  });
}

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, routeId } = await ctx.params;
    await parseGmBody(request, worldMapPinRestoreSchema);
    return restoreWorldMapRoute(
      userId,
      assertCampaignUuid(campaignId),
      assertEntityUuid(routeId, "Rota do mapa"),
    );
  });
}
