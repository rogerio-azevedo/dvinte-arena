import {
  createInviteInputSchema,
  revokeInviteInputSchema,
} from "@/lib/game/gm-campaign/schemas";
import { assertCampaignUuid, gmApi, parseGmBody } from "@/lib/server/gm-campaign/api";
import { createGmInvite, revokeGmInvite } from "@/lib/server/gm-campaign/store";

type Context = { params: Promise<{ campaignId: string }> };

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId } = await ctx.params;
    const input = await parseGmBody(request, createInviteInputSchema);
    return createGmInvite(userId, assertCampaignUuid(campaignId), input);
  });
}

export function DELETE(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId } = await ctx.params;
    const input = await parseGmBody(request, revokeInviteInputSchema);
    return revokeGmInvite(userId, assertCampaignUuid(campaignId), input.inviteId);
  });
}
