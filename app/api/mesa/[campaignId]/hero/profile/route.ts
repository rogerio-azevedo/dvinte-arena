import { z } from "zod";
import { assertCampaignUuid, gmApi, parseGmBody } from "@/lib/server/gm-campaign/api";
import { runCampaignHeroProfile } from "@/lib/server/gm-campaign/hero-sheet-store";
import type { ProfileUpdateInput } from "@/lib/game/profile";

const campaignHeroProfileSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  profile: z.record(z.string(), z.unknown()).optional(),
  portrait: z.unknown().optional(),
  heroId: z.uuid().optional(),
});

type Context = { params: Promise<{ campaignId: string }> };

export function PUT(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId } = await ctx.params;
    const input = await parseGmBody(request, campaignHeroProfileSchema);
    const { heroId, ...rest } = input;
    return runCampaignHeroProfile(
      userId,
      assertCampaignUuid(campaignId),
      rest as ProfileUpdateInput,
      heroId,
    );
  });
}
