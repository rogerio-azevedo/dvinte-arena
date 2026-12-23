import { sessionPlanCreateSchema } from "@/lib/game/gm-campaign/prep";
import { assertCampaignUuid, gmApi, parseGmBody } from "@/lib/server/gm-campaign/api";
import {
  createSessionPlan,
  listSessionPlans,
} from "@/lib/server/gm-campaign/prep-store";

type Context = { params: Promise<{ campaignId: string }> };

export function GET(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId } = await ctx.params;
    const url = new URL(request.url);
    const includeArchived = url.searchParams.get("includeArchived") === "true";
    return listSessionPlans(userId, assertCampaignUuid(campaignId), { includeArchived });
  });
}

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId } = await ctx.params;
    const body = await parseGmBody(request, sessionPlanCreateSchema, { maxBytes: 128 * 1024 });
    return createSessionPlan(userId, assertCampaignUuid(campaignId), body);
  });
}
