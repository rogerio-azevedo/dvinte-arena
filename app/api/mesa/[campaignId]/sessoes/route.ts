import { z } from "zod";
import { assertCampaignUuid, gmApi, parseGmBody } from "@/lib/server/gm-campaign/api";
import { openGmSession } from "@/lib/server/gm-campaign/store";

type Context = { params: Promise<{ campaignId: string }> };

const openSessionSchema = z.object({
  title: z.string().trim().max(80).optional(),
  mapPresetId: z.string().min(1).max(80).optional(),
});

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId } = await ctx.params;
    const input = await parseGmBody(request, openSessionSchema);
    return openGmSession(userId, assertCampaignUuid(campaignId), input);
  });
}
