import { chapterCreateSchema } from "@/lib/game/gm-campaign/organizer";
import { assertCampaignUuid, gmApi, parseGmBody } from "@/lib/server/gm-campaign/api";
import {
  createCampaignChapter,
  listCampaignChapters,
} from "@/lib/server/gm-campaign/organizer-store";

type Context = { params: Promise<{ campaignId: string }> };

export function GET(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId } = await ctx.params;
    const url = new URL(request.url);
    const includeArchived = url.searchParams.get("includeArchived") === "true";
    return listCampaignChapters(userId, assertCampaignUuid(campaignId), { includeArchived });
  });
}

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId } = await ctx.params;
    const input = await parseGmBody(request, chapterCreateSchema, { maxBytes: 131_072 });
    return createCampaignChapter(userId, assertCampaignUuid(campaignId), input);
  });
}
