import { sessionRecapCreateSchema } from "@/lib/game/gm-campaign/prep";
import { assertCampaignUuid, gmApi, parseGmBody } from "@/lib/server/gm-campaign/api";
import {
  listSessionRecaps,
  saveSessionRecap,
} from "@/lib/server/gm-campaign/prep-store";

type Context = { params: Promise<{ campaignId: string; sessionId: string }> };

export function GET(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, sessionId } = await ctx.params;
    return listSessionRecaps(
      userId,
      assertCampaignUuid(campaignId),
      assertCampaignUuid(sessionId),
    );
  });
}

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, sessionId } = await ctx.params;
    const body = await parseGmBody(request, sessionRecapCreateSchema, { maxBytes: 64 * 1024 });
    return saveSessionRecap(
      userId,
      assertCampaignUuid(campaignId),
      assertCampaignUuid(sessionId),
      body,
    );
  });
}
