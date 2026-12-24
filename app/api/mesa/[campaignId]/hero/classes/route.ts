import { z } from "zod";
import { ClassLevelCommandSchema } from "@/lib/server/classes";
import { assertCampaignUuid, gmApi, parseGmBody } from "@/lib/server/gm-campaign/api";
import { runCampaignHeroClasses } from "@/lib/server/gm-campaign/hero-sheet-store";

const campaignHeroClassBodySchema = ClassLevelCommandSchema.and(
  z.object({ heroId: z.uuid().optional() }),
);

type Context = { params: Promise<{ campaignId: string }> };

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId } = await ctx.params;
    const input = await parseGmBody(request, campaignHeroClassBodySchema);
    const { heroId, ...command } = input;
    return runCampaignHeroClasses(userId, assertCampaignUuid(campaignId), command, heroId);
  });
}
