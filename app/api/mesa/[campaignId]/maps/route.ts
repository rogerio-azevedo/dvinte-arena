import { mapCreateSchema } from "@/lib/game/gm-campaign/map-draft";
import { assertCampaignUuid, gmApi, parseGmBody } from "@/lib/server/gm-campaign/api";
import { createCampaignMap, listCampaignMaps } from "@/lib/server/gm-campaign/map-store";

type Context = { params: Promise<{ campaignId: string }> };

export function GET(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId } = await ctx.params;
    const url = new URL(request.url);
    const includeArchived = url.searchParams.get("includeArchived") === "true";
    return listCampaignMaps(userId, assertCampaignUuid(campaignId), { includeArchived });
  });
}

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId } = await ctx.params;
    const input = await parseGmBody(request, mapCreateSchema, { maxBytes: 524_288 });
    return createCampaignMap(userId, assertCampaignUuid(campaignId), input);
  });
}
