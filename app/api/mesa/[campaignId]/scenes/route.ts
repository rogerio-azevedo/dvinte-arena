import { z } from "zod";
import { sceneCreateSchema } from "@/lib/game/gm-campaign/prep";
import { assertCampaignUuid, gmApi, parseGmBody } from "@/lib/server/gm-campaign/api";
import {
  createCampaignScene,
  listCampaignScenes,
} from "@/lib/server/gm-campaign/prep-store";

type Context = { params: Promise<{ campaignId: string }> };

export function GET(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId } = await ctx.params;
    const url = new URL(request.url);
    const includeArchived = url.searchParams.get("includeArchived") === "true";
    const chapterRaw = url.searchParams.get("chapterId");
    const chapterId = chapterRaw ? z.uuid().parse(chapterRaw) : undefined;
    return listCampaignScenes(userId, assertCampaignUuid(campaignId), {
      includeArchived,
      chapterId,
    });
  });
}

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId } = await ctx.params;
    const body = await parseGmBody(request, sceneCreateSchema, { maxBytes: 128 * 1024 });
    return createCampaignScene(userId, assertCampaignUuid(campaignId), body);
  });
}
