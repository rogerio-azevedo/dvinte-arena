import {
  gmGrantPrestigeAlignmentExceptionSchema,
  gmRevokePrestigeAlignmentExceptionSchema,
} from "@/lib/game/gm-campaign/prestige-alignment-exception";
import { assertCampaignUuid, gmApi, parseGmBody } from "@/lib/server/gm-campaign/api";
import {
  grantCampaignPrestigeAlignmentException,
  listCampaignPrestigeAlignmentExceptions,
  revokeCampaignPrestigeAlignmentException,
} from "@/lib/server/gm-campaign/prestige-alignment-exception";

type Context = { params: Promise<{ campaignId: string }> };

export function GET(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId } = await ctx.params;
    return listCampaignPrestigeAlignmentExceptions(userId, assertCampaignUuid(campaignId));
  });
}

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId } = await ctx.params;
    const input = await parseGmBody(request, gmGrantPrestigeAlignmentExceptionSchema);
    return grantCampaignPrestigeAlignmentException(
      userId,
      assertCampaignUuid(campaignId),
      input,
    );
  });
}

export function DELETE(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId } = await ctx.params;
    const input = await parseGmBody(request, gmRevokePrestigeAlignmentExceptionSchema);
    return revokeCampaignPrestigeAlignmentException(
      userId,
      assertCampaignUuid(campaignId),
      input,
    );
  });
}
