import { sessionSettlementCreateSchema } from "@/lib/game/gm-campaign/prep";
import { assertCampaignUuid, gmApi, parseGmBody } from "@/lib/server/gm-campaign/api";
import {
  applySessionSettlement,
  listSessionSettlements,
} from "@/lib/server/gm-campaign/prep-store";

type Context = { params: Promise<{ campaignId: string; sessionId: string }> };

export function GET(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, sessionId } = await ctx.params;
    return listSessionSettlements(
      userId,
      assertCampaignUuid(campaignId),
      assertCampaignUuid(sessionId),
    );
  });
}

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, sessionId } = await ctx.params;
    const body = await parseGmBody(request, sessionSettlementCreateSchema, { maxBytes: 32 * 1024 });
    return applySessionSettlement(
      userId,
      assertCampaignUuid(campaignId),
      assertCampaignUuid(sessionId),
      body,
    );
  });
}
