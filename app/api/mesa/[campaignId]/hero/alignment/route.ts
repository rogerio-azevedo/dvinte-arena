import { z } from "zod";
import { assertCampaignUuid, gmApi, parseGmBody } from "@/lib/server/gm-campaign/api";
import { runCampaignHeroAlignment } from "@/lib/server/gm-campaign/hero-sheet-store";

const campaignHeroAlignmentSchema = z.object({
  alignment: z.string().trim().min(1).max(40),
  heroId: z.uuid().optional(),
});

type Context = { params: Promise<{ campaignId: string }> };

export function PUT(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId } = await ctx.params;
    const input = await parseGmBody(request, campaignHeroAlignmentSchema);
    return runCampaignHeroAlignment(
      userId,
      assertCampaignUuid(campaignId),
      input.alignment,
      input.heroId,
    );
  });
}
