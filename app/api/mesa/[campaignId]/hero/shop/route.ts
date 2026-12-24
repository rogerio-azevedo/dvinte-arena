import { z } from "zod";
import { EconomyCommandSchema } from "@/lib/server/economy";
import { assertCampaignUuid, gmApi, parseGmBody } from "@/lib/server/gm-campaign/api";
import { runCampaignHeroShop } from "@/lib/server/gm-campaign/hero-sheet-store";

const campaignHeroShopBodySchema = EconomyCommandSchema.and(
  z.object({ heroId: z.uuid().optional() }),
);

type Context = { params: Promise<{ campaignId: string }> };

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId } = await ctx.params;
    const input = await parseGmBody(request, campaignHeroShopBodySchema);
    const { heroId, ...command } = input;
    return runCampaignHeroShop(userId, assertCampaignUuid(campaignId), command, heroId);
  });
}
