import {
  worldMapCreateSchema,
  worldMapPatchSchema,
} from "@/lib/game/gm-campaign/world-map";
import {
  assertCampaignUuid,
  assertEntityUuid,
  gmApi,
  parseGmBody,
} from "@/lib/server/gm-campaign/api";
import {
  createCampaignWorldMap,
  getCampaignWorldMapPayload,
  updateCampaignWorldMap,
} from "@/lib/server/gm-campaign/world-map-store";

type Context = { params: Promise<{ campaignId: string }> };

export function GET(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId } = await ctx.params;
    const url = new URL(request.url);
    const worldMapIdRaw = url.searchParams.get("worldMapId");
    const includeArchived = url.searchParams.get("includeArchived") === "true";
    return getCampaignWorldMapPayload(userId, assertCampaignUuid(campaignId), {
      ...(worldMapIdRaw
        ? { worldMapId: assertEntityUuid(worldMapIdRaw, "Mapa-múndi") }
        : {}),
      includeArchived,
    });
  });
}

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId } = await ctx.params;
    const input = await parseGmBody(request, worldMapCreateSchema);
    return createCampaignWorldMap(userId, assertCampaignUuid(campaignId), input);
  });
}

export function PATCH(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId } = await ctx.params;
    const input = await parseGmBody(request, worldMapPatchSchema);
    return updateCampaignWorldMap(userId, assertCampaignUuid(campaignId), input);
  });
}
