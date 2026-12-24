import { z } from "zod";
import { assertCampaignUuid, gmApi, parseGmBody } from "@/lib/server/gm-campaign/api";
import { runCampaignHeroToken } from "@/lib/server/gm-campaign/hero-sheet-store";

const campaignHeroTokenSchema = z.object({
  tokenId: z.string().trim().min(1).max(120),
  heroId: z.uuid().optional(),
});

type Context = { params: Promise<{ campaignId: string }> };

export function PUT(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId } = await ctx.params;
    const input = await parseGmBody(request, campaignHeroTokenSchema);
    return runCampaignHeroToken(userId, assertCampaignUuid(campaignId), input.tokenId, input.heroId);
  });
}
