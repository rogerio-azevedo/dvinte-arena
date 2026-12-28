import {
  assertCampaignUuid,
  assertEntityUuid,
  gmApi,
  readGmJsonBody,
} from "@/lib/server/gm-campaign/api";
import { createDrizzlePeerDelegationService } from "@/lib/server/gm-campaign/peer-delegation-store";

type Context = {
  params: Promise<{ campaignId: string; sessionId: string; leaseId: string }>;
};

export function POST(request: Request, ctx: Context) {
  return gmApi(request, async ({ userId }) => {
    const { campaignId, sessionId, leaseId } = await ctx.params;
    const cid = assertCampaignUuid(campaignId);
    const sid = assertEntityUuid(sessionId, "Sessão");
    const rawInput = await readGmJsonBody(request, 8192);
    const service = createDrizzlePeerDelegationService();
    return service.terminateDelegation({
      requesterUserId: userId,
      campaignId: cid,
      sessionId: sid,
      leaseId,
      rawInput,
    });
  });
}
