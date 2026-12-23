import { z } from "zod";
import { scenePatchSchema } from "@/lib/game/gm-campaign/prep";
import { assertCampaignUuid, gmApi, parseGmBody } from "@/lib/server/gm-campaign/api";
import {
  archiveCampaignScene,
  restoreCampaignScene,
  updateCampaignScene,
} from "@/lib/server/gm-campaign/prep-store";

type Context = { params: Promise<{ campaignId: string; sceneId: string }> };

const actionSchema = z.object({ action: z.literal("restore") });

export function PATCH(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, sceneId } = await ctx.params;
    const body = await parseGmBody(request, scenePatchSchema, { maxBytes: 128 * 1024 });
    return updateCampaignScene(
      userId,
      assertCampaignUuid(campaignId),
      assertCampaignUuid(sceneId),
      body,
    );
  });
}

export function DELETE(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, sceneId } = await ctx.params;
    return archiveCampaignScene(
      userId,
      assertCampaignUuid(campaignId),
      assertCampaignUuid(sceneId),
    );
  });
}

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, sceneId } = await ctx.params;
    await parseGmBody(request, actionSchema);
    return restoreCampaignScene(
      userId,
      assertCampaignUuid(campaignId),
      assertCampaignUuid(sceneId),
    );
  });
}
