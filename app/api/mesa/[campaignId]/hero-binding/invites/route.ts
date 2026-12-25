import {
  gmHeroBindingInviteCreateSchema,
  gmHeroBindingInviteRevokeSchema,
} from "@/lib/game/gm-campaign/hero-binding";
import { assertCampaignUuid, gmApi, parseGmBody } from "@/lib/server/gm-campaign/api";
import {
  createHeroBindingInvite,
  requireHeroBindingEnabled,
  revokeHeroBindingInvite,
} from "@/lib/server/gm-campaign/hero-binding-store";

type Context = { params: Promise<{ campaignId: string }> };

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId } = await ctx.params;
    const cid = assertCampaignUuid(campaignId);
    requireHeroBindingEnabled(cid);
    const input = await parseGmBody(request, gmHeroBindingInviteCreateSchema);
    return createHeroBindingInvite(userId, cid, input);
  });
}

export function DELETE(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId } = await ctx.params;
    const cid = assertCampaignUuid(campaignId);
    requireHeroBindingEnabled(cid);
    const input = await parseGmBody(request, gmHeroBindingInviteRevokeSchema);
    return revokeHeroBindingInvite(userId, cid, input.inviteId);
  });
}
