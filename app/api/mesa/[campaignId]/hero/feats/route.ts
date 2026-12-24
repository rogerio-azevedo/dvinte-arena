import { z } from "zod";
import { assertCampaignUuid, gmApi, parseGmBody } from "@/lib/server/gm-campaign/api";
import { runCampaignHeroFeats } from "@/lib/server/gm-campaign/hero-sheet-store";

const campaignHeroFeatsSchema = z.object({
  feats: z.array(z.string().min(1)).max(30),
  weaponFocusId: z.string().min(1).max(120).optional(),
  spellFocusSchool: z.string().min(1).max(60).optional(),
  skillFocusId: z.string().min(1).max(60).optional(),
  divineMetamagicFeatId: z.string().min(1).max(80).optional(),
  heroId: z.uuid().optional(),
});

type Context = { params: Promise<{ campaignId: string }> };

export function PUT(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId } = await ctx.params;
    const input = await parseGmBody(request, campaignHeroFeatsSchema);
    const { heroId, ...selection } = input;
    return runCampaignHeroFeats(userId, assertCampaignUuid(campaignId), selection, heroId);
  });
}
