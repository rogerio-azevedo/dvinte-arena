import { z } from "zod";
import { assertCampaignUuid, gmApi, parseGmBody } from "@/lib/server/gm-campaign/api";
import { revokeGmMember } from "@/lib/server/gm-campaign/store";

type Context = { params: Promise<{ campaignId: string }> };

const revokeMemberSchema = z.object({
  userId: z.string().min(1).max(120),
});

export function DELETE(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId } = await ctx.params;
    const input = await parseGmBody(request, revokeMemberSchema);
    return revokeGmMember(userId, assertCampaignUuid(campaignId), input.userId);
  });
}
