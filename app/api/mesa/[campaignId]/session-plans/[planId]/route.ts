import { z } from "zod";
import { sessionPlanPatchSchema } from "@/lib/game/gm-campaign/prep";
import { assertCampaignUuid, gmApi, parseGmBody } from "@/lib/server/gm-campaign/api";
import {
  archiveSessionPlan,
  restoreSessionPlan,
  updateSessionPlan,
} from "@/lib/server/gm-campaign/prep-store";

type Context = { params: Promise<{ campaignId: string; planId: string }> };

const actionSchema = z.object({ action: z.literal("restore") });

export function PATCH(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, planId } = await ctx.params;
    const body = await parseGmBody(request, sessionPlanPatchSchema, { maxBytes: 128 * 1024 });
    return updateSessionPlan(
      userId,
      assertCampaignUuid(campaignId),
      assertCampaignUuid(planId),
      body,
    );
  });
}

export function DELETE(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, planId } = await ctx.params;
    return archiveSessionPlan(
      userId,
      assertCampaignUuid(campaignId),
      assertCampaignUuid(planId),
    );
  });
}

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, planId } = await ctx.params;
    await parseGmBody(request, actionSchema);
    return restoreSessionPlan(
      userId,
      assertCampaignUuid(campaignId),
      assertCampaignUuid(planId),
    );
  });
}
