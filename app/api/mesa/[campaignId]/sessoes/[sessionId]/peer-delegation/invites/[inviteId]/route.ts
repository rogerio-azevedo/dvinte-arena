import {
  assertCampaignUuid,
  assertEntityUuid,
  gmApi,
  readGmJsonBody,
} from "@/lib/server/gm-campaign/api";
import { createDrizzlePeerDelegationService } from "@/lib/server/gm-campaign/peer-delegation-store";

type Context = {
  params: Promise<{ campaignId: string; sessionId: string; inviteId: string }>;
};

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, sessionId, inviteId } = await ctx.params;
    const cid = assertCampaignUuid(campaignId);
    const sid = assertEntityUuid(sessionId, "Sessão");
    const rawInput = await readGmJsonBody(request, 8192);
    const service = createDrizzlePeerDelegationService();
    return service.respondToInvite({
      requesterUserId: userId,
      campaignId: cid,
      sessionId: sid,
      inviteId,
      rawInput,
    });
  });
}
