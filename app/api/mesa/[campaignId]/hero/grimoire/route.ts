import { z } from "zod";
import { GrimoireCommandSchema } from "@/lib/server/grimoire";
import { assertCampaignUuid, gmApi, parseGmBody } from "@/lib/server/gm-campaign/api";
import { runCampaignHeroGrimoire } from "@/lib/server/gm-campaign/hero-sheet-store";

const campaignHeroGrimoireBodySchema = GrimoireCommandSchema.and(
  z.object({ heroId: z.uuid().optional() }),
);

type Context = { params: Promise<{ campaignId: string }> };

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId } = await ctx.params;
    const input = await parseGmBody(request, campaignHeroGrimoireBodySchema);
    const { heroId, ...command } = input;
    return runCampaignHeroGrimoire(userId, assertCampaignUuid(campaignId), command, heroId);
  });
}
